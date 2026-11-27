import { supabaseAdmin as db } from "../../config/supabase.js";
import { executeOperation, validateProviderOperation } from "../../services/finance/financeProvider.js";
import { uuid, invalid } from "./financeAccess.js";

export async function processOperation(operation) {
  if (operation.kind !== "refund") throw Object.assign(new Error("Only customer refunds can be processed here. Record partner transfers in Admin → Payout Management."), { status: 410 });
  const {data: current,error: beginError}=await db.rpc("begin_finance_operation",{p_id:operation.id,p_cancel:false});
  if(beginError)throw Object.assign(new Error(beginError.message),{status:409});
  operation=current;
  const result = await executeOperation(operation);
  validateProviderOperation(operation, result);
  const { error } = await db.rpc("reconcile_finance_operation", { p_id: operation.id, p_provider_id: result.id, p_status: result.status });
  if (error) throw error;
  return { id: operation.id, providerId: result.id, status: result.status, kind: operation.kind };
}

export async function createOperation(req, res, next) {
  try {
    const { id, kind, targetId, amount, reason, serviceFailureReportId } = req.body || {};
    if (kind === "payout") throw Object.assign(new Error("Partner payouts are recorded in Admin → Payout Management."), { status: 410 });
    if (serviceFailureReportId && (kind !== "refund" || !uuid.test(serviceFailureReportId))) throw invalid("A valid service failure report can only be linked to a refund.");
    if (!uuid.test(id || "") || !uuid.test(targetId || "") || kind !== "refund" || typeof reason !== "string" || reason.trim().length < 3 || reason.length > 500) throw invalid("Enter a valid customer refund request.");
    const paise = kind === "refund" ? Math.round(Number(amount) * 100) : null;
    if (kind === "refund" && (!/^\d+(\.\d{1,2})?$/.test(String(amount)) || !Number.isSafeInteger(paise) || paise < 100)) throw invalid("Refund must be at least INR 1, with at most two decimal places.");
    const { data: reserved, error } = await db.rpc("reserve_finance_operation", { p_id: id, p_kind: kind, p_target: targetId, p_amount: paise, p_reason: reason.trim(), p_actor: req.user.id, p_account_number: null });
    if (error) throw Object.assign(new Error(error.message), { status: 409 });
    const data = reserved;
    if (serviceFailureReportId) {
      const { error: linkError } = await db.rpc("link_service_failure_refund", { p_report: serviceFailureReportId, p_operation: id, p_actor: req.user.id });
      if (linkError) throw Object.assign(new Error(linkError.message), { status: 409 });
    }
    if(req.body.prepareOnly===true) return res.json({id:data.id,amountPaise:data.amount_paise,status:data.status});
    res.json(await processOperation(data));
  } catch (error) { next(error); }
}
export async function reconcileOperation(req, res, next) {
  try {
    if (!uuid.test(req.params.id)) throw invalid("Invalid operation ID.");
    const { data, error } = await db.from("finance_operations").select("*").eq("id", req.params.id).single();
    if (error) throw error;
    if (data.kind !== "refund") throw Object.assign(new Error("Only customer refunds can be reconciled here."), { status: 410 });
    res.json(await processOperation(data));
  } catch (error) { next(error); }
}

