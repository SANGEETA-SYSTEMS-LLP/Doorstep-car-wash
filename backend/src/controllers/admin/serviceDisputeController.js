import { supabaseAdmin as db } from "../../config/supabase.js";
import { createWasherEarning } from "../../services/finance/earningService.js";

const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export async function releaseServiceDispute(req, res, next) {
  try {
    if (!uuidPattern.test(req.params.disputeId || "")) {
      return res.status(400).json({ message: "Invalid service dispute ID." });
    }
    const { resolutionNote, action } = req.body || {};
    if (typeof resolutionNote !== "string" || resolutionNote.trim().length < 3 || resolutionNote.trim().length > 1000) {
      return res.status(400).json({ message: "Add a resolution note between 3 and 1000 characters." });
    }
    if (!["release_for_confirmation", "cancel_for_refund"].includes(action)) {
      return res.status(400).json({ message: "Choose whether to reopen the service for customer confirmation or cancel it for refund." });
    }
    const { data, error } = await db.rpc("resolve_booking_service_dispute", {
      p_dispute_id: req.params.disputeId,
      p_actor_id: req.user.id,
      p_resolution_note: resolutionNote.trim(),
      p_action: action,
    });
    if (error) {
      const status = error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 409;
      return res.status(status).json({ message: error.message || "Unable to resolve service dispute." });
    }
    if (action === "release_for_confirmation") {
      try { await createWasherEarning(data?.booking?.id); }
      catch (earningError) { console.error("Unable to refresh earning ledger after dispute resolution:", earningError); }
    }
    return res.json({ success: true, ...data });
  } catch (error) { next(error); }
}

export async function setBookingPaymentHold(req, res, next) {
  try {
    if (!uuidPattern.test(req.params.bookingId || "")) return res.status(400).json({ message: "Invalid booking ID." });
    const { action, reason } = req.body || {};
    if (!["hold", "release"].includes(action)) return res.status(400).json({ message: "Choose whether to hold or release this payment." });
    if (typeof reason !== "string" || reason.trim().length < 3 || reason.trim().length > 1000) {
      return res.status(400).json({ message: "Add a reason or release note between 3 and 1000 characters." });
    }
    const { data, error } = await db.rpc("set_booking_payment_hold", {
      p_booking_id: req.params.bookingId,
      p_actor_id: req.user.id,
      p_action: action,
      p_reason: reason.trim(),
    });
    if (error) {
      const status = error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 409;
      return res.status(status).json({ message: error.message || "Unable to update payment hold." });
    }
    if (action === "release") {
      try { await createWasherEarning(req.params.bookingId); }
      catch (earningError) { console.error("Unable to refresh earning ledger after releasing payment hold:", earningError); }
    }
    return res.json({ success: true, ...data });
  } catch (error) { next(error); }
}
