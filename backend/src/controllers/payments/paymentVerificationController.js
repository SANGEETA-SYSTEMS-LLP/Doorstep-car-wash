import { supabaseAdmin, getRazorpay } from "./paymentDependencies.js";
import { customerIdForUser } from "./paymentDependencies.js";
import { validateCapturedPayment } from "../../services/payments/paymentValidation.js";
import { completeCapturedBookingPayment } from "../../services/payments/completeCapturedBookingPayment.js";
import crypto from "node:crypto";

export async function verifyPayment(req, res) {
  let verifiedOrderId;
  let verifiedPaymentId;
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body || {};
    verifiedOrderId = razorpay_order_id;
    verifiedPaymentId = razorpay_payment_id;

    if (typeof razorpay_order_id !== "string" || !/^order_[A-Za-z0-9]{6,64}$/.test(razorpay_order_id)
      || typeof razorpay_payment_id !== "string" || !/^pay_[A-Za-z0-9]{6,64}$/.test(razorpay_payment_id)
      || typeof razorpay_signature !== "string" || !/^[a-f0-9]{64}$/i.test(razorpay_signature)) {
      return res.status(400).json({ success: false, message: "Payment verification details are missing." });
    }

    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) throw Object.assign(new Error("Online payments are not configured."), { status: 503 });

    const customerId = await customerIdForUser(req.user.id);
    const { data: payment, error: paymentError } = await supabaseAdmin.from("payments")
      .select(`
        *,
        booking:bookings (
          id,
          customer_id,
          status,
          platform_fee
        )
      `)
      .eq("provider_order_id", razorpay_order_id)
      .maybeSingle();
    if (paymentError) throw paymentError;
    if (!payment) return res.status(404).json({ success: false, message: "Payment order not found." });
    if (payment.customer_id !== customerId) return res.status(403).json({ success: false, message: "Not authorized." });

    const expectedSignature = crypto.createHmac("sha256", secret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest();
    const suppliedSignature = Buffer.from(razorpay_signature, "hex");
    if (suppliedSignature.length !== expectedSignature.length
      || !crypto.timingSafeEqual(suppliedSignature, expectedSignature)) {
      return res.status(400).json({ success: false, message: "Invalid payment signature." });
    }

    // The Razorpay modal may report a transient callback issue after the
    // webhook already committed the capture. Return the durable result for
    // this exact provider payment instead of asking the customer to retry a
    // completed checkout.
    if (payment.status === "paid") {
      if (payment.provider_payment_id !== razorpay_payment_id) {
        return res.status(409).json({ success: false, message: "This order was completed with a different payment. Contact support before retrying." });
      }
      return res.json({
        success: true,
        bookingId: payment.booking?.id || payment.booking_id,
        status: payment.booking?.status || "payment_completed",
        paymentStatus: "paid",
        message: "Payment completed successfully. Your booking is awaiting washer assignment.",
      });
    }

    const razorpay = getRazorpay();
    const [captured, razorpayOrder] = await Promise.all([
      razorpay.payments.fetch(razorpay_payment_id),
      razorpay.orders.fetch(razorpay_order_id),
    ]);
    if (captured?.status === "authorized" && captured?.captured !== true) {
      return res.status(503).json({
        success: false,
        message: "Payment authorization is still processing. Keep this booking open; we are checking for capture.",
      });
    }
    validateCapturedPayment(captured, payment, razorpay_payment_id, razorpayOrder);

    const completion = await completeCapturedBookingPayment(payment, captured);
    if (completion.outcome === "cancelled") {
      return res.json({
        success: true,
        bookingId: completion.booking_id,
        status: "cancelled",
        paymentStatus: "paid",
        refundStatus: completion.refundStatus,
        message: "The booking was cancelled before payment capture. The captured payment is being returned to the original payment method.",
      });
    }

    return res.json({
      success: true,
      bookingId: completion.booking_id,
      status: completion.booking?.status || completion.status,
      paymentStatus: "paid",
      message: "Payment completed successfully. Your booking is awaiting washer assignment.",
    });
  } catch (error) {
    console.error("Payment verification failed", {
      name: typeof error.name === "string" ? error.name : "Error",
      code: typeof error.code === "string" ? error.code : undefined,
      status: Number.isInteger(error.status) ? error.status : undefined,
      message: typeof error.message === "string" ? error.message : undefined,
    });

    // A timeout can occur after the completion RPC committed. Reconcile the
    // exact order/payment pair from the durable row before replying with an
    // error, so the UI never invites a second charge for an already-paid job.
    if (verifiedOrderId && verifiedPaymentId) {
      try {
        const customerId = await customerIdForUser(req.user.id);
        const { data: payment, error: lookupError } = await supabaseAdmin.from("payments")
          .select("id,booking_id,customer_id,status,provider_payment_id,booking:bookings(id,status)")
          .eq("provider_order_id", verifiedOrderId)
          .maybeSingle();
        if (lookupError) throw lookupError;
        if (payment?.customer_id === customerId && payment.status === "paid"
          && payment.provider_payment_id === verifiedPaymentId) {
          return res.json({
            success: true,
            bookingId: payment.booking?.id || payment.booking_id,
            status: payment.booking?.status || "payment_completed",
            paymentStatus: "paid",
            message: "Payment completed successfully. Your booking is awaiting washer assignment.",
          });
        }
      } catch (reconciliationError) {
        console.error("Payment verification reconciliation failed", {
          name: typeof reconciliationError.name === "string" ? reconciliationError.name : "Error",
          code: typeof reconciliationError.code === "string" ? reconciliationError.code : undefined,
        });
      }
    }

    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500
      ? error.status
      : error.status === 503 ? 503 : 502;
    return res.status(status).json({
      success: false,
      message: error.status === 503
        ? error.message
        : "We could not confirm the payment yet. Check the booking status before retrying.",
    });
  }
}
