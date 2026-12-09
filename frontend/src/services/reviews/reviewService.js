import { apiRequest } from "../core/api";

export function createReview(
  bookingId,
  { rating, comment, monthlyScheduleId = null }
) {
  return apiRequest(
    `/reviews/bookings/${bookingId}`,
    {
      method: "POST",
      body: JSON.stringify({
        rating,
        comment,
        monthlyScheduleId,
      }),
    }
  );
}

export function skipReview(
  bookingId,
  monthlyScheduleId = null
) {
  return apiRequest(
    `/reviews/bookings/${bookingId}/skip`,
    {
      method: "POST",
      body: JSON.stringify({ monthlyScheduleId }),
    }
  );
}
