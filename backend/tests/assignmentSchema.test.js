import { test, mock } from "node:test";
import assert from "node:assert/strict";
let calls = [];
let assigned = false;
let bookingStatus = "finding_washer";
const db = { from(table) {
  const call = { table, steps: [] }; calls.push(call);
  const query = {};
  for (const method of ["select", "eq", "in", "is", "update", "upsert", "maybeSingle", "single"]) query[method] = (...args) => { call.steps.push([method, ...args]); return query; };
  query.then = (resolve, reject) => {
    let data;
    if (table === "bookings") {
      if (call.steps.some(s => s[0] === "update")) {
        const statusFilter = call.steps.find(s => s[0] === "eq" && s[1] === "status")?.[2];
        if (statusFilter === "payment_completed" && bookingStatus === "payment_completed" && !assigned) {
          data = { id: "booking", status: "payment_completed", assigned_washer_id: null };
        } else data = null;
      }
      else if (call.steps.some(s => s[0] === "eq" && s[1] === "assigned_washer_id")) data = [];
      else data = { id: "booking", booking_number: "CW-1", status: bookingStatus, assigned_washer_id: assigned ? "another-washer" : null, latitude: 17, longitude: 78, scheduled_date: "2026-10-13", scheduled_start_time: "10:00:00", package: { service_id: "service", duration_minutes: 30 } };
    }
    if (table === "washers") data = [{ id: "washer-record", user_id: "washer-account", is_active: true, status: "available", jobs_completed: 10, service_radius_km: 5, rating: 4.8, availability: [{ day_of_week: 2, start_time: "08:00:00", end_time: "18:00:00", is_available: true }], skills: [{ service_id: "service" }], location: { latitude: 17, longitude: 78, updated_at: new Date().toISOString() } }];
    if (table === "booking_assignments") data = call.steps.some(s => s[0] === "upsert") ? { id: "offer" } : [];
    return Promise.resolve({ data }).then(resolve, reject);
  };
  return query;
} };
mock.module("../src/config/supabase.js", { namedExports: { supabaseAdmin: db } });
const { assignWasherToBooking } = await import("../src/services/booking/bookingAssignmentService.js");
test("payment completed booking is reserved for supervisor review", async () => {
  calls = []; assigned = false; bookingStatus = "payment_completed";
  const result = await assignWasherToBooking("booking");
  assert.equal(result.assigned, false);
  assert.equal(result.requires_supervisor, true);
  assert.equal(result.supervisorReviewRequired, true);
  assert.equal(result.bookingId, "booking");
  assert.equal(result.status, "payment_completed");
  assert.ok(calls.some(call => call.table === "bookings" && call.steps.some(step => step[0] === "eq" && step[1] === "status" && step[2] === "payment_completed")));
  assert.ok(!calls.some(call => call.table === "booking_assignments"));
});
test("pending booking is not automatically assigned to a washer", async () => {
  calls = []; assigned = false; bookingStatus = "pending";
  const result = await assignWasherToBooking("booking");
  assert.equal(result.assigned, false);
  assert.equal(result.requires_supervisor, true);
  assert.equal(result.supervisorReviewRequired, true);
  assert.equal(result.bookingId, "booking");
  assert.ok(!calls.some(call => call.table === "booking_assignments"));
});
