import { supabaseAdmin } from "../../config/supabase.js";
import { assignWasherToBooking } from "../booking/bookingAssignmentService.js";
import { refundLateCapturedBookingPayment } from "../booking/cancellationRefundService.js";
import { createWasherEarning } from "../finance/earningService.js";

function databaseUpdateRequired(error) {
  return ["42883", "PGRST202"].includes(error?.code);
}

/** Persist a validated capture atomically, then run retryable post-payment work. */
export async function completeCapturedBookingPayment(payment, captured) {
  const { data: completion, error } = await supabaseAdmin.rpc("complete_booking_payment", {
    p_payment_id: payment.id,
    p_provider_payment_id: captured.id,
    p_provider_method: typeof captured.method === "string" ? captured.method : null,
  });

  if (error) {
    if (databaseUpdateRequired(error)) {
      throw Object.assign(
        new Error("Payment completion RPC is missing from the database. Initialize a new empty project with the ordered SQL files in supabase/README.md, or deploy a reviewed forward migration to an existing project."),
        { status: 503, cause: error },
      );
    }
    throw error;
  }
  if (!completion?.success || !completion.booking_id) {
    throw new Error("Payment completion returned an invalid result.");
  }

  if (completion.outcome === "cancelled") {
    let cancellation = null;
    let refundNeedsRetry = false;
    try {
      const { data: booking, error: bookingError } = await supabaseAdmin.from("bookings")
        .select("id,status,platform_fee")
        .eq("id", completion.booking_id)
        .maybeSingle();
      if (bookingError) throw bookingError;
      if (!booking) throw new Error("Cancelled booking not found after payment capture.");
      cancellation = await refundLateCapturedBookingPayment({
        ...payment,
        provider_payment_id: captured.id,
        amount: Number(captured.amount) / 100,
      }, booking);
    } catch (refundError) {
      refundNeedsRetry = true;
      // The cancellation refund reconciler retries pending refunds. The
      // capture is already committed, so do not tell the customer it failed.
      console.error("Late captured booking refund needs reconciliation:", {
        bookingId: completion.booking_id,
        name: typeof refundError.name === "string" ? refundError.name : "Error",
        code: typeof refundError.code === "string" ? refundError.code : undefined,
      });
      const { data: latestCancellation } = await supabaseAdmin.from("booking_cancellations")
        .select("status")
        .eq("booking_id", completion.booking_id)
        .maybeSingle();
      cancellation = latestCancellation;
    }

    return {
      ...completion,
      refundStatus: cancellation?.status || "refund_pending",
      postPaymentError: refundNeedsRetry,
    };
  }

  // Payment and booking are already committed. Retryable downstream work must
  // not turn a captured payment into a failed response to the customer.
  try {
    const { error: scheduleError } = await supabaseAdmin.from("monthly_wash_schedules")
      .update({ status: "pending_assignment", updated_at: new Date().toISOString() })
      .eq("booking_id", completion.booking_id).eq("status", "pending_payment");
    if (scheduleError) throw scheduleError;
    const { data: scheduleRows, error: lookupError } = await supabaseAdmin.from("monthly_wash_schedules")
      .select("id").eq("booking_id", completion.booking_id).limit(1);
    if (lookupError) throw lookupError;
    if (scheduleRows?.length) {
      const { data: parentBooking, error: parentError } = await supabaseAdmin.from("bookings")
        .select("customer_id,booking_number").eq("id", completion.booking_id).single();
      if (parentError) throw parentError;
      const { data: priorNotifications, error: priorNotificationError } = await supabaseAdmin.from("customer_notifications")
        .select("id").eq("booking_id", completion.booking_id).eq("event_type", "monthly_schedule_confirmed").limit(1);
      if (priorNotificationError) throw priorNotificationError;
      if (!priorNotifications?.length) {
       const { error: notificationError } = await supabaseAdmin.from("customer_notifications").insert({
        customer_id: parentBooking.customer_id, booking_id: completion.booking_id,
        booking_number: parentBooking.booking_number, event_type: "monthly_schedule_confirmed",
        title: "Monthly wash schedule confirmed",
        message: `Payment is confirmed. Your monthly wash visits are scheduled; the Area Supervisor will assign a washer to each visit.`,
       });
       if (notificationError) throw notificationError;
      }
    }
    if (!scheduleRows?.length) await assignWasherToBooking(completion.booking_id);
    const { data: booking, error: bookingError } = await supabaseAdmin.from("bookings")
      .select("id,status,assigned_washer_id")
      .eq("id", completion.booking_id)
      .maybeSingle();
    if (bookingError) throw bookingError;
    if (!booking) throw new Error("Booking not found after payment completion.");
    if (booking.assigned_washer_id && !scheduleRows?.length) await createWasherEarning(booking.id);
    return { ...completion, status: booking.status, booking };
  } catch (postPaymentError) {
    console.error("Post-payment booking work needs reconciliation:", {
      bookingId: completion.booking_id,
      name: typeof postPaymentError.name === "string" ? postPaymentError.name : "Error",
      code: typeof postPaymentError.code === "string" ? postPaymentError.code : undefined,
    });
    return { ...completion, booking: null, postPaymentError: true };
  }
}
