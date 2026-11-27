import { supabaseAdmin as db } from "../../config/supabase.js";
import { encryptPayoutDestination } from "../../services/finance/payoutDestinationCrypto.js";
import { parsePayoutDestination } from "../../services/finance/payoutDestinationInput.js";

function requireSupervisor(req) {
  if (req.profile?.role !== "supervisor" || req.profile?.is_active === false) {
    throw Object.assign(new Error("Active supervisor account required."), { status: 403 });
  }
}

export async function getSupervisorPayout(req, res, next) {
  try {
    requireSupervisor(req);
    const { data, error } = await db.from("supervisor_payout_accounts")
      .select("account_label,updated_at").eq("supervisor_id", req.user.id).maybeSingle();
    if (error) throw error;
    res.json({ account: data || null });
  } catch (error) { next(error); }
}

export async function saveSupervisorPayout(req, res, next) {
  try {
    requireSupervisor(req);
    const { destination, label, error: validationError } = parsePayoutDestination(req.body || {}, "Enter the account holder name, account number and valid IFSC.");
    if (validationError) return res.status(400).json({ message: validationError });
    const { error } = await db.from("supervisor_payout_accounts").upsert({
      supervisor_id: req.user.id,
      fund_account_id: null,
      destination_encrypted: encryptPayoutDestination(destination),
      account_label: label,
      updated_by: req.user.id,
      updated_at: new Date().toISOString(),
    }, { onConflict: "supervisor_id" });
    if (error) throw error;
    res.json({ success: true, account: { account_label: label } });
  } catch (error) {
    res.status(error.status || 503).json({ message: error.status ? error.message : "Payout settings are unavailable. Please contact support." });
  }
}
