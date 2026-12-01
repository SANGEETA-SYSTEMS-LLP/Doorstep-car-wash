import { test, mock } from "node:test";
import assert from "node:assert/strict";

let rpcError;
let rpcData;
let pendingOffer;
let lookupError;
let rpcCalls;

const db = {
  from(table) {
    const query = { table, filters: [] };
    for (const method of ["select", "eq", "gt", "maybeSingle", "order", "limit"]) {
      query[method] = (...args) => { query.filters.push([method, ...args]); return query; };
    }
    query.then = (resolve, reject) => Promise.resolve({
      data: query.table === "bookings" ? { id: "booking-id", status: "payment_completed", assigned_washer_id: null, service_address: "Bhubaneswar, 751001", latitude: 20.3, longitude: 85.8 } : pendingOffer,
      error: query.table === "booking_assignments" ? lookupError : null,
    }).then(resolve, reject);
    return query;
  },
  async rpc(name, args) {
    rpcCalls.push({ name, args });
    return { data: rpcData, error: rpcError };
  },
};

mock.module("../src/config/supabase.js", { namedExports: { supabaseAdmin: db } });
mock.module("../src/services/supervisor/supervisorServiceArea.js", {
  namedExports: { isWithinSupervisorArea: () => true },
});

const { assignSupervisorWasher } = await import("../src/controllers/supervisor/supervisorAssignmentController.js");

function reset() {
  rpcError = null;
  rpcData = { id: "assignment-id", status: "pending" };
  pendingOffer = null;
  lookupError = null;
  rpcCalls = [];
}

async function call() {
  let status = 200;
  let body;
  await assignSupervisorWasher({
    params: { bookingId: "booking-id" },
    body: { washerId: "washer-id" },
    user: { id: "supervisor-id" },
    profile: { role: "supervisor" },
    supervisorArea: { address: "Bhubaneswar, 751001" },
  }, {
    status(code) { status = code; return this; },
    json(data) { body = data; return this; },
  });
  return { status, body };
}

test("assignment RPC returns the created offer", async () => {
  reset();
  const result = await call();
  assert.equal(result.status, 200);
  assert.equal(result.body.assignment.id, "assignment-id");
  assert.equal(rpcCalls[0].name, "supervisor_assign_washer");
});

test("assignment timeout resolves a committed pending offer", async () => {
  reset();
  rpcError = { status: 504, message: "Upstream request timeout" };
  pendingOffer = [{ id: "assignment-id", booking_id: "booking-id", washer_id: "washer-id", status: "pending" }];
  const result = await call();
  assert.equal(result.status, 200);
  assert.equal(result.body.assignment.id, "assignment-id");
});

test("database lookup failure after timeout responds with retryable JSON 503", async () => {
  reset();
  rpcError = { status: 504, message: "Upstream request timeout" };
  lookupError = { code: "XX000", message: "database unavailable" };
  const result = await call();
  assert.equal(result.status, 503);
  assert.match(result.body.message, /Refresh the job before retrying/);
});
