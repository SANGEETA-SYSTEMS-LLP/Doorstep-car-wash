import { supabaseAdmin } from "../../../config/supabase.js";
import { getCustomerBooking, uuidPattern } from "./customerBookingAccess.js";

import { createWasherEarning } from "../../../services/finance/earningService.js";
import { getSignedServicePhotos } from "../../serviceOperations/servicePhotoController.js";

export async function confirmService(req, res) {
  if (!uuidPattern.test(req.params.bookingId || "")) return res.status(400).json({message:"Invalid booking ID."});
  try {
    const {data, error} = await supabaseAdmin.rpc("confirm_customer_service", {p_booking_id:req.params.bookingId,p_user_id:req.user.id});
    if (error) throw error;
    await createWasherEarning(req.params.bookingId);
    return res.json({success:true,booking:data});
  } catch(error) { return res.status(409).json({message:error.message || "Unable to confirm service."}); }
}

export async function rejectService(req, res) {
  if (!uuidPattern.test(req.params.bookingId || "")) return res.status(400).json({ message: "Invalid booking ID." });
  try {
    const { reason } = req.body || {};
    if (typeof reason !== "string" || reason.trim().length < 5 || reason.trim().length > 1000) {
      return res.status(400).json({ message: "Tell us what went wrong (5 to 1000 characters)." });
    }
    const { data, error } = await supabaseAdmin.rpc("reject_customer_service", {
      p_booking_id: req.params.bookingId,
      p_user_id: req.user.id,
      p_reason: reason.trim(),
    });
    if (error) throw error;
    return res.json({ success: true, ...data });
  } catch (error) {
    return res.status(error.status || 409).json({ message: error.message || "Unable to report this service issue." });
  }
}
