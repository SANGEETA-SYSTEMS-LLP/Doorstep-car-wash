import { supabaseAdmin } from "../../config/supabase.js";
import { getCustomerBooking, getBookingWasher, closeBookingAndReleaseWasher, getCustomerMonthlyVisit, skipMonthlyVisitReview } from "./reviewAccess.js";

export async function skipReview(
  req,
  res
) {
  try {
    const { monthlyScheduleId } = req.body || {};
    const monthlyVisit = monthlyScheduleId ? await getCustomerMonthlyVisit(monthlyScheduleId, req.user.id) : null;
    if (monthlyScheduleId && !monthlyVisit) return res.status(404).json({ message: "Monthly wash visit not found." });
    const booking = monthlyVisit ? await getCustomerBooking(monthlyVisit.booking_id, req.user.id) : await getCustomerBooking(req.params.bookingId, req.user.id);

    if (!booking) {
      return res.status(404).json({
        message: "Booking not found.",
      });
    }

    if (monthlyVisit && booking.status === "closed") return res.status(409).json({ message: "This monthly plan is already closed." });

    if (monthlyVisit ? monthlyVisit.status !== "completed" : (
      !["customer_confirmed", "payment_completed", "closed"].includes(booking.status)
    )) {
      return res.status(400).json({
        message:
          "Confirm the completed service before closing this booking.",
      });
    }

    if (monthlyVisit) await skipMonthlyVisitReview(monthlyVisit);
    else {
      const washer = await getBookingWasher(booking);
      await closeBookingAndReleaseWasher(booking, washer);
    }

    return res.json({
      success: true,
      status: "closed",
    });
  } catch (error) {
    console.error(
      "Skip review and close booking:",
      error
    );

    return res.status(400).json({
      success: false,
      message:
        error.message ||
        "Unable to close booking.",
    });
  }
}
