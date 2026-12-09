import {
  apiRequest,
} from "../core/api";

export function completeMonthlyWash(scheduleId) {
  return apiRequest(`/washer/monthly-schedules/${encodeURIComponent(scheduleId)}/complete`, { method: "POST" });
}

const monthlyWashPath = scheduleId => `/washer/monthly-schedules/${encodeURIComponent(scheduleId)}`;
export const acceptMonthlyWash = scheduleId => apiRequest(`${monthlyWashPath(scheduleId)}/accept`, { method: "POST" });
export const declineMonthlyWash = scheduleId => apiRequest(`${monthlyWashPath(scheduleId)}/decline`, { method: "POST" });
export const startMonthlyWashJourney = scheduleId => apiRequest(`${monthlyWashPath(scheduleId)}/start-journey`, { method: "POST" });
export const arriveAtMonthlyWash = scheduleId => apiRequest(`${monthlyWashPath(scheduleId)}/arrived`, { method: "POST" });
export const startMonthlyWashService = scheduleId => apiRequest(`${monthlyWashPath(scheduleId)}/start-service`, { method: "POST" });
export const markMonthlyWashingComplete = scheduleId => apiRequest(`${monthlyWashPath(scheduleId)}/washing-complete`, { method: "POST" });

export function uploadMonthlyWashPhotos({ scheduleId, type, files }) {
  const formData = new FormData();
  formData.append("type", type);
  Array.from(files || []).slice(0, 5).forEach(file => formData.append("photos", file));
  return apiRequest(`${monthlyWashPath(scheduleId)}/photos`, { method: "POST", body: formData });
}

export function startWasherJourney(
  bookingId
) {
  return apiRequest(
    `/washer/bookings/${bookingId}/start-journey`,
    {
      method: "POST",
    }
  );
}

export function sendWasherLocation({
  latitude,
  longitude,
  heading,
  accuracy,
  speed,
}) {
  return apiRequest(
    "/washer/location",
    {
      method: "POST",

      body: JSON.stringify({
        latitude,
        longitude,
        heading,
        accuracy,
        speed,
      }),
    }
  );
}

export function markWasherArrived(
  bookingId
) {
  return apiRequest(
    `/washer/bookings/${bookingId}/arrived`,
    {
      method: "POST",
    }
  );
}

export function startBookingService(
  bookingId
) {
  return apiRequest(
    `/washer/bookings/${bookingId}/start-service`,
    {
      method: "POST",
    }
  );
}

export function completeBookingService(bookingId) {
  return apiRequest(`/washer/bookings/${bookingId}/complete-service`, {
    method: "POST",
  });
}

export function validateWasherService(bookingId) {
  return apiRequest(`/washer/bookings/${bookingId}/validate-service`, {
    method: "POST",
  });
}
