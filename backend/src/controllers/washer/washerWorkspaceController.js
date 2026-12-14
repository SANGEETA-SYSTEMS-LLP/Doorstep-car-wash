import { supabaseAdmin } from "../../config/supabase.js";
import { washerForUser, washerWorkspace, washerBooking, activeJobStatuses } from "../../services/washer/washerWorkspaceService.js";
export async function getWorkspace(req, res) {
  try { return res.json({ success: true, ...await washerWorkspace(req.user.id) }); }
  catch (error) { console.error("Washer workspace:", error); return res.status(error.status || 500).json({ message: error.status ? error.message : "Unable to load washer jobs." }); }
}
export async function getJob(req, res) {
  if (!/^[a-f0-9-]{36}$/i.test(req.params.bookingId)) return res.status(400).json({ message: "Invalid booking ID." });
  try { return res.json({ success: true, booking: await washerBooking(req.user.id, req.params.bookingId) }); }
  catch (error) { console.error("Washer job:", error); return res.status(error.status || 500).json({ message: error.status ? error.message : "Unable to load job details." }); }
}

export async function setAvailability(req, res) {
  if (typeof req.body?.online !== "boolean") return res.status(400).json({ message: "Online status must be true or false." });
  try {
    const washer = await washerForUser(req.user.id);
    if (req.body.online && !washer.is_verified) return res.status(403).json({ message: "Supervisor verification is required before you can go online and receive jobs." });
    if (req.body.online) {
      const { data: payoutAccount, error: payoutError } = await supabaseAdmin
        .from("washer_payout_accounts").select("washer_id,account_label,destination_encrypted,fund_account_id").eq("washer_id", washer.id).maybeSingle();
      if (payoutError) throw payoutError;
      if (!payoutAccount?.account_label || !(payoutAccount.destination_encrypted || payoutAccount.fund_account_id)) return res.status(403).json({ message: "Add and save your payout account in Profile before going online and receiving job assignments." });
    }
    const { data: active, error: checkError } = await supabaseAdmin.from("bookings").select("id,status,service_validated_at").eq("assigned_washer_id", washer.id).in("status", activeJobStatuses).limit(20);
    if (checkError) throw checkError;
    const hasActiveJob = (active || []).some(booking => booking.status !== "service_completed" || !booking.service_validated_at);
    if (hasActiveJob) return res.status(409).json({ message: "Complete your active job before changing availability." });
    const { data, error } = await supabaseAdmin.from("washers").update({ status: req.body.online ? "available" : "offline", updated_at: new Date().toISOString() }).eq("id", washer.id).eq("status", washer.status).select("id, status").maybeSingle();
    if (error) throw error;
    if (!data) return res.status(409).json({ message: "Availability changed. Refresh and try again." });
    return res.json({ success: true, washer: data });
  } catch (error) { console.error("Washer availability:", error); return res.status(error.status || 500).json({ message: error.status ? error.message : "Unable to update availability." }); }
}
