import { test, mock } from "node:test";
import assert from "node:assert/strict";

let result;
let call;
const client = {
  from(table) {
    call = { table, steps: [] };
    const query = {};
    for (const method of ["select", "eq", "upsert", "single", "maybeSingle"]) {
      query[method] = (...args) => { call.steps.push([method, ...args]); return query; };
    }
    query.then = (resolve, reject) => Promise.resolve(result).then(resolve, reject);
    return query;
  },
};

mock.module("../src/config/supabase.js", { namedExports: { supabaseAdmin: client } });
const { getSupervisorServiceArea, saveSupervisorServiceArea } =
  await import("../src/controllers/supervisor/supervisorServiceAreaController.js");

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test("supervisor service area save upserts the validated address and map point", async () => {
  const area = {
    supervisor_id: "supervisor-1", address: "Bhubaneswar, Odisha, 751001, India",
    latitude: 20.2603, longitude: 85.83945, updated_at: "2026-11-27T00:00:00.000Z",
  };
  result = { data: area, error: null };
  const req = {
    user: { id: "supervisor-1" }, profile: { role: "supervisor" },
    body: { address: area.address, latitude: area.latitude, longitude: area.longitude },
  };
  const res = response();
  let forwardedError;
  await saveSupervisorServiceArea(req, res, error => { forwardedError = error; });

  assert.equal(forwardedError, undefined);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.area, area);
  assert.equal(call.table, "supervisor_service_areas");
  assert.deepEqual(call.steps[0], ["upsert", {
    supervisor_id: "supervisor-1", address: area.address, latitude: area.latitude,
    longitude: area.longitude, updated_at: call.steps[0][1].updated_at,
  }, { onConflict: "supervisor_id" }]);
});

test("service area save reports Supabase errors to the API error handler", async () => {
  const databaseError = { code: "42P01", message: "relation does not exist" };
  result = { data: null, error: databaseError };
  const req = {
    user: { id: "supervisor-1" }, profile: { role: "supervisor" },
    body: { address: "Bhubaneswar, Odisha, 751001, India", latitude: 20.2603, longitude: 85.83945 },
  };
  const res = response();
  let forwardedError;
  await saveSupervisorServiceArea(req, res, error => { forwardedError = error; });
  assert.equal(forwardedError, databaseError);
});

test("service area read returns the saved area for the authenticated supervisor", async () => {
  const area = { supervisor_id: "supervisor-1", address: "Bhubaneswar, Odisha, 751001, India" };
  result = { data: area, error: null };
  const req = { user: { id: "supervisor-1" }, profile: { role: "supervisor" } };
  const res = response();
  await getSupervisorServiceArea(req, res, error => { throw error; });
  assert.deepEqual(res.body, { area, required: true, radiusKm: 7 });
  assert.deepEqual(call.steps, [
    ["select", "supervisor_id,address,latitude,longitude,updated_at"],
    ["eq", "supervisor_id", "supervisor-1"],
    ["maybeSingle"],
  ]);
});
