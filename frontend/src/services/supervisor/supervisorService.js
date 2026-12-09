import {
  apiRequest,
} from "../core/api";

export function getSupervisorDashboard() {
  return apiRequest(
    "/supervisor/dashboard"
  );
}

export function getSupervisorWasherRoster() {
  return apiRequest("/supervisor/washer-roster");
}

export function getSupervisorEarnings() {
  return apiRequest("/supervisor/earnings");
}

export function getSupervisorJobs() {
  return apiRequest(
    "/supervisor/jobs"
  );
}

export function getSupervisorMonthlySchedules() {
  return apiRequest("/supervisor/monthly-schedules");
}

export function assignWasherToMonthlySchedule(scheduleId, washerId) {
  return apiRequest(`/supervisor/monthly-schedules/${encodeURIComponent(scheduleId)}/assign`, {
    method: "POST",
    body: JSON.stringify({ washerId }),
  });
}

export function getSupervisorEscalations() {
  return apiRequest(
    "/supervisor/escalations"
  );
}

export function getSupervisorExtraCharges() {
  return apiRequest(
    "/supervisor/extra-charges"
  );
}

export function reviewSupervisorExtraCharge(
  requestId,
  action,
  note = ""
) {
  return apiRequest(
    `/supervisor/extra-charges/${requestId}`,
    {
      method: "PATCH",

      body: JSON.stringify({
        action,
        note,
      }),
    }
  );
}

export function getSupervisorJobDetails(bookingId) {
  return apiRequest(
    `/supervisor/jobs/${bookingId}`
  );
}

export function validateSupervisorService(bookingId) {
  return apiRequest(`/supervisor/jobs/${bookingId}/validate`, {
    method: "POST",
  });
}

export function getEscalationDetails(bookingId) {
  return apiRequest(
    `/supervisor/escalations/${bookingId}`
  );
}

export function assignWasherToBooking(
  bookingId,
  washerId
) {
  // This POST creates a real washer offer. Never automatically replay it after
  // an ambiguous gateway failure; the first request may already have committed.
  return apiRequest(`/supervisor/jobs/${bookingId}/assign`, {
    method: "POST",
    body: JSON.stringify({ washerId }),
  });
}
export const acceptSupervisorBooking = id => apiRequest(`/supervisor/jobs/${encodeURIComponent(id)}/accept`, { method: "POST" });
