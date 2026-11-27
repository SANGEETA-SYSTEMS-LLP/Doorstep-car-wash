import { supabaseAdmin as db } from "../../config/supabase.js";
import { encryptPayoutDestination } from "../../services/finance/payoutDestinationCrypto.js";
import { parsePayoutDestination } from "../../services/finance/payoutDestinationInput.js";

async function ownWasher(req) {
  if (req.profile?.role !== "washer") throw Object.assign(new Error("Washer access required."), { status: 403 });
  const { data, error } = await db.from("washers").select("id,user_id,is_active").eq("user_id", req.user.id).maybeSingle();
  if (error) throw error;
  if (!data?.is_active) throw Object.assign(new Error("Active washer account required."), { status: 403 });
  return data;
}
function respondError(res, error) {
  // Never log request bodies, bank details or provider response objects.
  return res.status(error.status || 503).json({ message: error.status ? error.message : "Payout settings are unavailable. Please contact support." });
}
export async function getWasherPayout(req, res) {
  try {
    const washer = await ownWasher(req);
    const { data, error } = await db.from("washer_payout_accounts").select("account_label,updated_at").eq("washer_id", washer.id).maybeSingle();
    if (error) throw error;
    res.json({ account: data || null });
  } catch (error) { respondError(res, error); }
}
export async function saveWasherPayout(req, res) {
  try {
    const washer = await ownWasher(req);
    const { destination, label, error: validationError } = parsePayoutDestination(req.body || {}, "Enter the account holder name, a numeric account number (up to 34 digits) and a valid IFSC.");
    if (validationError) return res.status(400).json({ message: validationError });
    const { error } = await db.from("washer_payout_accounts").upsert({ washer_id: washer.id,
      fund_account_id: null, destination_encrypted: encryptPayoutDestination(destination), account_label: label, updated_by: req.user.id, updated_at: new Date().toISOString() }, { onConflict: "washer_id" });
    if (error) throw error;
    res.json({ success: true, account: { account_label: label } });
  } catch (error) { respondError(res, error); }
}
