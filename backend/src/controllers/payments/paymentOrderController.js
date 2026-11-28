import { supabaseAdmin, getRazorpay } from "./paymentDependencies.js";
import { customerIdForUser } from "./paymentDependencies.js";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function createPaymentOrder(
  req,
  res
) {
  try {
    const razorpay = getRazorpay();
    const { bookingId } =
      req.params;
    if (!uuidPattern.test(bookingId || "")) {
      return res.status(400).json({ message: "Invalid booking ID." });
    }
    const customerId = await customerIdForUser(req.user.id);

    // The SQL RPC locks the booking row and reserves one payment row in the
    // same transaction. Cancellation uses the same booking-first lock order.
    const { data: reservation, error: reservationError } = await supabaseAdmin.rpc("reserve_razorpay_payment_order", {
      p_booking_id: bookingId,
      p_customer_id: customerId,
    });
    if (reservationError) {
      if (["42883", "PGRST202"].includes(reservationError.code)) {
        return res.status(503).json({ message: "Payment checkout needs a database update. Apply the ordered supabase/migrations SQL, then retry." });
      }
      if (reservationError.code === "P0002") return res.status(404).json({ message: "Booking not found." });
      if (reservationError.code === "55000") {
        const message = reservationError.message || "This booking is not eligible for online payment.";
        const status = /payment window has expired/i.test(message) ? 410 : /cancelled/i.test(message) ? 409 : 400;
        return res.status(status).json({ message });
      }
      throw reservationError;
    }
    const booking = reservation?.booking;
    const totalAmount = Number(booking?.total_amount);
    const amountPaise = Math.round(totalAmount * 100);
    if (!booking?.id || !booking.booking_number || !Number.isFinite(totalAmount)
      || totalAmount <= 0 || !Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
      throw new Error("Payment reservation returned invalid booking details.");
    }
    const payment = reservation?.payment;
    if (!payment?.id) throw new Error("Payment reservation returned incomplete data.");
    if (payment.status === "paid") return res.status(409).json({ message: "This booking is already paid." });
    if (Number(payment.amount) !== totalAmount) return res.status(409).json({ message: "Existing payment amount needs reconciliation before checkout." });

    if (payment.provider_order_id) {
      const { data: currentBooking, error: currentBookingError } = await supabaseAdmin.from("bookings")
        .select("status").eq("id", booking.id).eq("customer_id", customerId).maybeSingle();
      if (currentBookingError) throw currentBookingError;
      if (!currentBooking || currentBooking.status === "cancelled") return res.status(409).json({ message: "This booking was cancelled before checkout could continue." });
      return res.json({ success: true, paymentId: payment.id, orderId: payment.provider_order_id, amount: amountPaise, currency: "INR", keyId: process.env.RAZORPAY_KEY_ID, bookingNumber: booking.booking_number });
    }
    if (!reservation.created) {
      // Another request for this same booking may be creating the Razorpay
      // order. Wait briefly for it to attach the order instead of showing a
      // transient conflict to the customer after a single click.
      for (let attempt = 0; attempt < 10; attempt += 1) {
        await new Promise(resolve => setTimeout(resolve, 500));
        const { data: pendingPayment, error: pendingPaymentError } = await supabaseAdmin.from("payments")
          .select("status,provider_order_id,amount")
          .eq("id", payment.id)
          .maybeSingle();
        if (pendingPaymentError) throw pendingPaymentError;
        if (pendingPayment?.status === "paid") return res.status(409).json({ message: "This booking is already paid." });
        if (pendingPayment?.provider_order_id) {
          return res.json({
            success: true,
            paymentId: payment.id,
            orderId: pendingPayment.provider_order_id,
            amount: amountPaise,
            currency: "INR",
            keyId: process.env.RAZORPAY_KEY_ID,
            bookingNumber: booking.booking_number,
          });
        }
      }
      // The SQL function allows atomic recovery after the bounded provider
      // request's lease expires. Never claim the payment has failed here.
      return res.status(503).json({ message: "Payment checkout is still being prepared. Please retry in a moment; your booking is safe." });
    }

    let order;
    const recoverProviderOrder = async () => {
      const providerOrders = await razorpay.orders.all({ count: 100, receipt: booking.booking_number });
      const matches = (providerOrders?.items || []).filter(candidate => candidate?.notes?.payment_id === payment.id
        && candidate.amount === amountPaise && candidate.currency === "INR");
      if (matches.length > 1) {
        throw Object.assign(new Error("Multiple provider orders need payment reconciliation."), { status: 503 });
      }
      return matches[0] || null;
    };
    try {
      order = await recoverProviderOrder() || await razorpay.orders.create({
        amount:
          amountPaise,

        currency:
          "INR",

        receipt:
          booking.booking_number,

        notes: {
          payment_id: payment.id,
          booking_id:
            booking.id,

          customer_id:
            booking.customer_id,
        },
      });
    } catch (providerError) {
      // A network timeout is ambiguous: Razorpay may have accepted the order
      // even though its response did not reach us. Keep the reservation alive
      // briefly so concurrent requests cannot create another provider order.
      const ambiguousProviderOutcome = providerError.code === "ECONNABORTED"
        || providerError.code === "ETIMEDOUT"
        || providerError.code === "ECONNRESET"
        || providerError.code === "ERR_CANCELED"
        || providerError.code === "EAI_AGAIN"
        || providerError.statusCode >= 500;
      if (ambiguousProviderOutcome) {
        try {
          order = await recoverProviderOrder();
        } catch (recoveryError) {
          console.error("Payment order recovery failed:", { code: recoveryError.code, statusCode: recoveryError.statusCode });
        }
        if (order) {
          // Rejoin the normal validation and payment-row attachment path below.
        } else {
          const { error: leaseError } = await supabaseAdmin.from("payments")
            .update({ updated_at: new Date().toISOString() })
            .eq("id", payment.id).eq("status", "created").is("provider_order_id", null);
          if (leaseError) console.error("Payment reservation lease refresh failed:", { code: leaseError.code });
          throw Object.assign(new Error("Payment provider is taking longer than expected. Retry this booking shortly."), { status: 503 });
        }
      } else {
        const { error: releaseError } = await supabaseAdmin.from("payments")
          .update({ status: "failed", updated_at: new Date().toISOString() })
          .eq("id", payment.id).eq("status", "created").is("provider_order_id", null);
        if (releaseError) console.error("Payment reservation release failed:", { code: releaseError.code });
        throw providerError;
      }
    }
    if (!/^order_[A-Za-z0-9]+$/.test(order?.id || "") || order.amount !== amountPaise || order.currency !== "INR") {
      await supabaseAdmin.from("payments").update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("id", payment.id).eq("status", "created").is("provider_order_id", null);
      throw new Error("Payment provider returned an invalid order response.");
    }

    const { data: updatedPayment, error: paymentError } = await supabaseAdmin.from("payments")
      .update({ provider_order_id: order.id, updated_at: new Date().toISOString() })
      .eq("id", payment.id).eq("status", "created").is("provider_order_id", null)
      .select("id,status,amount,provider_order_id").maybeSingle();
    if (paymentError) throw paymentError;
    if (!updatedPayment?.provider_order_id) {
      const { data: attachedPayment, error: attachedPaymentError } = await supabaseAdmin.from("payments")
        .select("id,status,amount,provider_order_id").eq("id", payment.id).maybeSingle();
      if (attachedPaymentError) throw attachedPaymentError;
      if (attachedPayment?.provider_order_id) {
        return res.json({ success: true, paymentId: attachedPayment.id, orderId: attachedPayment.provider_order_id, amount: amountPaise, currency: "INR", keyId: process.env.RAZORPAY_KEY_ID, bookingNumber: booking.booking_number });
      }
      throw Object.assign(new Error("The provider order could not be attached to its reserved payment."), { status: 503 });
    }

    const { data: currentBooking, error: currentBookingError } = await supabaseAdmin.from("bookings")
      .select("status").eq("id", booking.id).eq("customer_id", customerId).maybeSingle();
    if (currentBookingError) throw currentBookingError;
    if (!currentBooking || currentBooking.status === "cancelled") return res.status(409).json({ message: "This booking was cancelled before checkout could continue." });

    return res.status(201).json({
      success: true,

      paymentId:
      updatedPayment.id,

      orderId:
        order.id,

      amount:
        order.amount,

      currency:
        order.currency,

      keyId:
        process.env.RAZORPAY_KEY_ID,

      bookingNumber:
        booking.booking_number,
    });
  } catch (error) {
    console.error("Create payment order failed", {
      name: typeof error.name === "string" ? error.name : "Error",
      code: typeof error.code === "string" ? error.code : undefined,
    });

    // This endpoint is idempotent per booking: after a transient failure the
    // customer can safely retry and receive the order already attached to the
    // reserved payment. Report temporary backend/provider failures as 503 so
    // the client can perform that bounded retry instead of surfacing a dead-end 502.
    const status = error.status === 502 ? 503 : error.status || 503;
    return res.status(status).json({
      success: false,
      message: error.status === 503
        ? error.message
        : "Payment checkout is temporarily unavailable. Retrying the same booking is safe.",
    });
  }
}

