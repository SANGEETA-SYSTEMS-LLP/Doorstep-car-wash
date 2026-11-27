import { supabaseAdmin as db } from "../../config/supabase.js";
import { uuid, invalid } from "./financeAccess.js";
import { randomUUID } from "node:crypto";

const pageSize = 25;
const validStatuses = new Set(["pending", "paid", "failed", "cancelled"]);
const validTypes = new Set(["washer", "supervisor"]);
const validMethods = new Set(["upi", "bank_transfer"]);
const csvCell = value => `"${String(value ?? "").replaceAll('"', '""')}"`;

function filtersFromQuery(query) {
  const filters = {};
  const { status, transactionStatus, recipientType, bookingId, paymentMethod, transactionReference, from, to, search } = query;
  if (status) { if (!validStatuses.has(status)) throw invalid("Invalid payout status filter."); filters.status = status; }
  if (transactionStatus) { if (!new Set(["successful","failed"]).has(transactionStatus)) throw invalid("Invalid transaction result filter."); filters.transactionStatus = transactionStatus; }
  if (recipientType) { if (!validTypes.has(recipientType)) throw invalid("Invalid recipient filter."); filters.recipientType = recipientType; }
  if (bookingId) { if (!uuid.test(bookingId)) throw invalid("Enter a valid booking ID."); filters.bookingId = bookingId; }
  if (paymentMethod) { if (!validMethods.has(paymentMethod)) throw invalid("Invalid payment method filter."); filters.paymentMethod = paymentMethod; }
  if (transactionReference) filters.transactionReference = String(transactionReference).trim().slice(0, 120);
  if (from) { if (Number.isNaN(Date.parse(from))) throw invalid("Invalid start date."); filters.from = new Date(/^\d{4}-\d{2}-\d{2}$/.test(from) ? `${from}T00:00:00.000Z` : from).toISOString(); }
  if (to) { if (Number.isNaN(Date.parse(to))) throw invalid("Invalid end date."); filters.to = new Date(/^\d{4}-\d{2}-\d{2}$/.test(to) ? `${to}T23:59:59.999Z` : to).toISOString(); }
  if (filters.from && filters.to && filters.from > filters.to) throw invalid("Start date must be before end date.");
  if (search) filters.search = String(search).trim().slice(0, 120);
  return filters;
}

async function loadRows(filters, { page = 1, paginate = true } = {}) {
  let transactionPayoutIds = null;
  if (filters.paymentMethod || filters.transactionReference || filters.transactionStatus || filters.from || filters.to) {
    let txQuery = db.from("payout_transactions").select("payout_id");
    if (filters.paymentMethod) txQuery = txQuery.eq("payment_method", filters.paymentMethod);
    if (filters.transactionReference) txQuery = txQuery.ilike("transaction_reference", `%${filters.transactionReference}%`);
    if (filters.transactionStatus) txQuery = txQuery.eq("status", filters.transactionStatus);
    if (filters.from) txQuery = txQuery.gte("payment_date", filters.from);
    if (filters.to) txQuery = txQuery.lte("payment_date", filters.to);
    const { data: tx, error: txError } = await txQuery.limit(10000);
    if (txError) throw txError;
    transactionPayoutIds = [...new Set((tx || []).map(item => item.payout_id))];
  }
  let query = db.from("partner_payouts").select("id,booking_id,earning_id,recipient_id,recipient_type,amount,status,created_at,updated_at,paid_at,created_by", { count: "exact" }).order("created_at", { ascending: false });
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.payoutId) query = query.eq("id", filters.payoutId);
  if (filters.recipientType) query = query.eq("recipient_type", filters.recipientType);
  if (filters.bookingId) query = query.eq("booking_id", filters.bookingId);
  if (!filters.paymentMethod && !filters.transactionReference && !filters.transactionStatus && !filters.from && !filters.to) {
    if (filters.from) query = query.gte("created_at", filters.from);
    if (filters.to) query = query.lte("created_at", filters.to);
  }
  if (transactionPayoutIds) query = transactionPayoutIds.length ? query.in("id", transactionPayoutIds) : query.eq("id", "00000000-0000-0000-0000-000000000000");
  if (filters.search) {
    if (uuid.test(filters.search)) query = query.or(`id.eq.${filters.search},booking_id.eq.${filters.search},recipient_id.eq.${filters.search}`);
    else {
      const [bookings, profiles] = await Promise.all([
        db.from("bookings").select("id").ilike("booking_number", `%${filters.search}%`).limit(100),
        db.from("profiles").select("id").ilike("full_name", `%${filters.search}%`).limit(100),
      ]);
      const bookingError = bookings.error || profiles.error;
      if (bookingError) throw bookingError;
      const bookingIds = (bookings.data || []).map(row => row.id);
      const recipientIds = (profiles.data || []).map(row => row.id);
      const choices = [
        ...(bookingIds.length ? [`booking_id.in.(${bookingIds.join(",")})`] : []),
        ...(recipientIds.length ? [`recipient_id.in.(${recipientIds.join(",")})`] : [])];
      query = choices.length ? query.or(choices.join(",")) : query.eq("id", "00000000-0000-0000-0000-000000000000");
    }
  }
  let data = []; let count = 0;
  if (paginate) {
    const result = await query.range((page - 1) * pageSize, page * pageSize - 1);
    if (result.error) throw result.error;
    data = result.data || []; count = result.count || 0;
  } else {
    for (let start = 0; start < 1000000; start += 1000) {
      const result = await query.range(start, start + 999);
      if (result.error) throw result.error;
      data.push(...(result.data || [])); count = result.count || data.length;
      if ((result.data || []).length < 1000) break;
    }
  }
  const rows = data;
  const recipientIds = [...new Set(rows.map(row => row.recipient_id))];
  const bookingIds = [...new Set(rows.map(row => row.booking_id))];
  const [profiles, bookings, transactions] = await Promise.all([
    recipientIds.length ? db.from("profiles").select("id,full_name,phone,role").in("id", recipientIds) : Promise.resolve({ data: [], error: null }),
    bookingIds.length ? db.from("bookings").select("id,booking_number,total_amount,service_amount,status,payment_method").in("id", bookingIds) : Promise.resolve({ data: [], error: null }),
    rows.length ? db.from("payout_transactions").select("id,payout_id,payment_method,transaction_reference,amount,payment_date,status,notes,proof_path,recorded_by,created_at").in("payout_id", rows.map(row => row.id)).order("created_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
  ]);
  for (const result of [profiles, bookings, transactions]) if (result.error) throw result.error;
  const profileMap = new Map((profiles.data || []).map(row => [row.id, row]));
  const bookingMap = new Map((bookings.data || []).map(row => [row.id, row]));
  const byPayout = new Map();
  for (const tx of transactions.data || []) { if (!byPayout.has(tx.payout_id)) byPayout.set(tx.payout_id, []); byPayout.get(tx.payout_id).push(tx); }
  const recorderIds = [...new Set((transactions.data || []).map(row => row.recorded_by).filter(Boolean))];
  const recorders = recorderIds.length ? await db.from("profiles").select("id,full_name,role").in("id", recorderIds) : { data: [], error: null };
  if (recorders.error) throw recorders.error;
  const recorderMap = new Map((recorders.data || []).map(row => [row.id, row]));
  const enriched = rows.map(row => ({ ...row, recipient: profileMap.get(row.recipient_id) || null,
    booking: bookingMap.get(row.booking_id) || null,
    transactions: (byPayout.get(row.id) || []).filter(tx=>!filters.transactionStatus||tx.status===filters.transactionStatus).map(tx => ({ ...tx, recorded_by_profile: recorderMap.get(tx.recorded_by) || null })) }));
  await Promise.all(enriched.flatMap(row => row.transactions.map(async tx => {
    if (!tx.proof_path) return;
    const { data: signed, error: signError } = await db.storage.from("manual-payout-proofs").createSignedUrl(tx.proof_path, 300);
    if (signError) throw signError;
    tx.proof_url = signed.signedUrl;
    delete tx.proof_path;
  })));
  return { rows: enriched, count: count ?? enriched.length };
}

export async function listManualPayouts(req, res, next) {
  try {
    const page = Number(req.query.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw invalid("Invalid page.");
    const filters = filtersFromQuery(req.query);
    const [result, summaryResult] = await Promise.all([
      loadRows(filters, { page }),
      db.rpc("get_manual_payout_summary"),
    ]);
    if (summaryResult.error) throw summaryResult.error;
    res.json({ ...result, page, pageSize, summary: summaryResult.data || {} });
  } catch (error) { next(error); }
}

export async function getManualPayout(req, res, next) {
  try {
    if (!uuid.test(req.params.id)) throw invalid("Invalid payout ID.");
    const { rows } = await loadRows({ payoutId: req.params.id }, { paginate: false });
    const row = rows.find(item => item.id === req.params.id);
    if (!row) return res.status(404).json({ message: "Payout not found." });
    const { data: audit, error } = await db.from("payout_audit_logs").select("id,admin_id,action,old_status,new_status,remarks,created_at").eq("payout_id", row.id).order("created_at", { ascending: false });
    if (error) throw error;
    const adminIds = [...new Set((audit || []).map(item => item.admin_id).filter(Boolean))];
    const admins = adminIds.length ? await db.from("profiles").select("id,full_name,role").in("id", adminIds) : { data: [], error: null };
    if (admins.error) throw admins.error;
    const adminMap = new Map((admins.data || []).map(item => [item.id, item]));
    res.json({ payout: row, audit: (audit || []).map(item => ({ ...item, admin: adminMap.get(item.admin_id) || null })) });
  } catch (error) { next(error); }
}

export async function listPayoutApprovalRequests(req, res, next) {
  try {
    const { data: bookings, error } = await db.from("bookings")
      .select("id,booking_number,status,service_completed_at,service_validated_at,customer_confirmed_at,total_amount,service_amount,platform_fee,tax_amount,assigned_washer_id,payment_hold_at")
      .in("status", ["customer_confirmed", "payment_completed", "closed"])
      .not("service_validated_at", "is", null).not("customer_confirmed_at", "is", null)
      .is("payment_hold_at", null).order("service_completed_at", { ascending: false }).limit(1000);
    if (error) throw error;
    const candidates = bookings || [];
    if (!candidates.length) return res.json({ rows: [], count: 0 });
    const bookingIds = candidates.map(row => row.id);
    const washerIds = [...new Set(candidates.map(row => row.assigned_washer_id).filter(Boolean))];
    const [payments, washerEarnings, supervisorEarnings, approvals, disputes, washers] = await Promise.all([
      db.from("payments").select("booking_id,amount,status,payment_method").in("booking_id", bookingIds).eq("status", "paid"),
      db.from("washer_earnings").select("booking_id,washer_id,washer_amount,status").in("booking_id", bookingIds).eq("status", "pending"),
      db.from("supervisor_earnings").select("booking_id,supervisor_id,supervisor_amount,status").in("booking_id", bookingIds).eq("status", "pending"),
      db.from("partner_payout_approvals").select("booking_id").in("booking_id", bookingIds),
      db.from("booking_service_disputes").select("booking_id").in("booking_id", bookingIds).eq("status", "open"),
      washerIds.length ? db.from("washers").select("id,user_id,supervisor_id,is_active,is_verified").in("id", washerIds) : Promise.resolve({ data: [], error: null }),
    ]);
    for (const result of [payments,washerEarnings,supervisorEarnings,approvals,disputes,washers]) if (result.error) throw result.error;
    const paymentByBooking = new Map();
    for (const row of payments.data || []) if (!paymentByBooking.has(row.booking_id) || Number(paymentByBooking.get(row.booking_id).amount)<Number(row.amount)) paymentByBooking.set(row.booking_id,row);
    const washerEarningByBooking = new Map((washerEarnings.data || []).map(row=>[row.booking_id,row]));
    const supervisorEarningByBooking = new Map((supervisorEarnings.data || []).map(row=>[row.booking_id,row]));
    const approved = new Set((approvals.data || []).map(row=>row.booking_id));
    const disputed = new Set((disputes.data || []).map(row=>row.booking_id));
    const washerById = new Map((washers.data || []).map(row=>[row.id,row]));
    const profileIds = [...new Set((washers.data || []).flatMap(row=>[row.user_id,row.supervisor_id]).filter(Boolean))];
    const profiles = profileIds.length ? await db.from("profiles").select("id,full_name,role,is_active").in("id",profileIds) : { data: [], error: null };
    if (profiles.error) throw profiles.error;
    const profileById = new Map((profiles.data || []).map(row=>[row.id,row]));
    const rows = candidates.filter(booking => {
      const pay=paymentByBooking.get(booking.id), earning=washerEarningByBooking.get(booking.id);
      const washer=washerById.get(booking.assigned_washer_id);
      return !approved.has(booking.id) && !disputed.has(booking.id) && pay && Number(pay.amount)>=Number(booking.total_amount)
        && !["cod","cash"].includes(String(pay.payment_method||"").toLowerCase())
        && washer?.is_active && washer?.is_verified && profileById.get(washer?.user_id)?.is_active
        && earning && Number(earning.washer_amount)>0 && !booking.payment_hold_at;
    }).map(booking => {
      const earning=washerEarningByBooking.get(booking.id), washer=washerById.get(booking.assigned_washer_id);
      const supervisorEarning=supervisorEarningByBooking.get(booking.id);
      const supervisor=supervisorEarning?.supervisor_id ? profileById.get(supervisorEarning.supervisor_id) : null;
      return { ...booking, washer: { name: profileById.get(washer?.user_id)?.full_name || "Washer", amount: Number(earning.washer_amount) },
        supervisor: supervisor && supervisor.is_active && supervisor.role==="supervisor" && Number(supervisorEarning?.supervisor_amount)>0
          ? { name: supervisor.full_name || "Supervisor", amount: Number(supervisorEarning.supervisor_amount) } : null };
    });
    res.json({ rows, count: rows.length });
  } catch (error) { next(error); }
}

export async function approvePayoutRequest(req, res, next) {
  try {
    const { notes } = req.body || {};
    if (!uuid.test(req.params.bookingId) || (notes !== undefined && (typeof notes !== "string" || notes.length > 1000))) throw invalid("Invalid booking or approval note.");
    const { data, error } = await db.rpc("approve_partner_payout_booking", { p_booking_id:req.params.bookingId,p_actor_id:req.user.id,p_notes:notes?.trim()||null });
    if (error) throw Object.assign(new Error(error.message), { status:error.code==="42501"?403:409 });
    res.json(data);
  } catch (error) { next(error); }
}

export async function recordManualPayout(req, res, next) {
  try {
    const { paymentMethod, transactionReference, amount, paymentDate, status, notes } = req.body || {};
    const method = String(paymentMethod || "").toLowerCase();
    if (!uuid.test(req.params.id) || !validMethods.has(method)) throw invalid("Choose a valid payout and payment method.");
    if (status === "successful" && (typeof transactionReference !== "string" || transactionReference.trim().length < 3 || transactionReference.trim().length > 120)) throw invalid("Enter the actual UTR or transaction reference.");
    if (status === "failed" && transactionReference && (typeof transactionReference !== "string" || transactionReference.trim().length < 3 || transactionReference.trim().length > 120)) throw invalid("Transaction reference must be 3 to 120 characters when supplied.");
    if (!/^\d+(\.\d{1,2})?$/.test(String(amount)) || !Number.isFinite(Number(amount)) || Number(amount) <= 0) throw invalid("Enter a valid amount with up to two decimal places.");
    if (!Number.isFinite(Date.parse(paymentDate))) throw invalid("Enter the payment date.");
    if (!new Set(["successful", "failed"]).has(status)) throw invalid("Choose whether the external transfer succeeded or failed.");
    if (notes !== undefined && (typeof notes !== "string" || notes.length > 1000)) throw invalid("Notes must be 1000 characters or fewer.");
    let proofPath = null;
    if (req.file) {
      const extension = req.file.mimetype === "application/pdf" ? "pdf" : req.file.mimetype === "image/png" ? "png" : "jpg";
      proofPath = `${req.params.id}/${randomUUID()}.${extension}`;
      const { error: uploadError } = await db.storage.from("manual-payout-proofs").upload(proofPath, req.file.buffer, { contentType: req.file.mimetype, upsert: false });
      if (uploadError) throw uploadError;
    }
    const { data, error } = await db.rpc("record_manual_payout_transaction", {
      p_payout_id: req.params.id, p_actor_id: req.user.id, p_payment_method: method,
      p_reference: transactionReference?.trim() || null, p_amount: Number(amount), p_payment_date: new Date(paymentDate).toISOString(),
      p_status: status, p_notes: notes?.trim() || null, p_proof_path: proofPath,
    });
    if (error) {
      if (proofPath) await db.storage.from("manual-payout-proofs").remove([proofPath]).catch(() => {});
      throw Object.assign(new Error(error.message), { status: error.code === "42501" ? 403 : 409 });
    }
    res.status(201).json(data);
  } catch (error) { next(error); }
}

export async function cancelManualPayout(req, res, next) {
  try {
    const reason = req.body?.reason;
    if (!uuid.test(req.params.id) || req.body?.status !== "cancelled" || typeof reason !== "string" || reason.trim().length < 3 || reason.length > 1000) throw invalid("Set status to cancelled and add a reason (3 to 1000 characters).");
    const { data, error } = await db.rpc("cancel_manual_partner_payout", { p_payout_id: req.params.id, p_actor_id: req.user.id, p_reason: reason.trim() });
    if (error) throw Object.assign(new Error(error.message), { status: error.code === "42501" ? 403 : 409 });
    res.json({ payout: data });
  } catch (error) { next(error); }
}

export async function exportManualPayouts(req, res, next) {
  try {
    const filters = filtersFromQuery(req.query);
    const { rows } = await loadRows(filters, { paginate: false });
    const records = rows.flatMap(row => row.transactions.map(tx => ({ payout: row, transaction: tx })));
    const header = ["Payout ID","Booking ID","Booking Number","Recipient","Recipient Type","Amount INR","Payout Status","Payment Method","Transaction Reference","Transaction Status","Payment Date","Recorded By","Notes"];
    const body = records.map(({ payout, transaction }) => [payout.id,payout.booking_id,payout.booking?.booking_number,payout.recipient?.full_name,payout.recipient_type,payout.amount,payout.status,transaction.payment_method,transaction.transaction_reference,transaction.status,transaction.payment_date,transaction.recorded_by_profile?.full_name,transaction.notes].map(csvCell).join(","));
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="payout-history-${new Date().toISOString().slice(0,10)}.csv"`);
    res.send([header.map(csvCell).join(","), ...body].join("\r\n"));
  } catch (error) { next(error); }
}
