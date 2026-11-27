import { supabaseAdmin as db } from "../../config/supabase.js";

import { getWasherForUser } from "./accountAccess.js";

export async function myEarnings(req, res, next) {
  try {
    const washer = await getWasherForUser(req.user.id);
    const page = Number(req.query.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw Object.assign(new Error("Invalid page."), { status: 400 });
    const { data, count, error } = await db.from("washer_earnings").select("id, booking_id, gross_amount, platform_commission, supervisor_amount, washer_amount, status, settled_at, created_at", { count: "exact" }).eq("washer_id", washer.id).order("created_at", { ascending: false }).range((page - 1) * 25, page * 25 - 1);
    if (error) throw error;
    const bookingIds = [...new Set((data || []).map(row => row.booking_id).filter(Boolean))];
    let payments = [];
    if (bookingIds.length) {
      const result = await db.from("payments").select("booking_id,payment_method,status,paid_at,created_at")
        .in("booking_id", bookingIds).order("created_at", { ascending: false });
      if (result.error) throw result.error;
      payments = result.data || [];
    }
    const earningIds = (data || []).map(row => row.id);
    const payoutByEarning = new Map();
    for (let offset = 0; offset < earningIds.length; offset += 500) {
      const batch = earningIds.slice(offset, offset + 500);
      if (!batch.length) continue;
      const { data: payouts, error: payoutError } = await db.from("partner_payouts")
        .select("id,earning_id,status,paid_at,amount,recipient_type")
        .in("earning_id", batch).eq("recipient_id", req.user.id);
      if (payoutError) throw payoutError;
      const payoutIds = (payouts || []).map(row => row.id);
      const { data: transactions, error: transactionError } = payoutIds.length
        ? await db.from("payout_transactions").select("payout_id,payment_method,transaction_reference,payment_date,status").in("payout_id", payoutIds).order("created_at", { ascending: false })
        : { data: [], error: null };
      if (transactionError) throw transactionError;
      const transactionByPayout = new Map();
      for (const transaction of transactions || []) if (!transactionByPayout.has(transaction.payout_id)) transactionByPayout.set(transaction.payout_id, transaction);
      for (const payout of payouts || []) {
        const transaction = transactionByPayout.get(payout.id);
        payoutByEarning.set(payout.earning_id, {
          id: payout.id, status: payout.status, processed_at: payout.paid_at,
          payment_method: transaction?.payment_method === "upi" ? "UPI" : transaction?.payment_method === "bank_transfer" ? "Bank transfer" : "Manual transfer",
          transfer_status: transaction?.status || payout.status,
          transaction_reference: transaction?.transaction_reference || null,
        });
      }
    }
    const paymentByBooking = new Map();
    for (const payment of payments) {
      const previous = paymentByBooking.get(payment.booking_id);
      if (!previous || (payment.status === "paid" && previous.status !== "paid")) paymentByBooking.set(payment.booking_id, payment);
    }
    const rows = (data || []).map(row => {
      const payout = payoutByEarning.get(row.id) || null;
      return { ...row, payment: paymentByBooking.get(row.booking_id) || null, payout,
        payout_method: payout?.payment_method || (row.status === "settled" ? "Paid" : "Pending payout") };
    });
    res.json({ success: true, rows, count: count || 0, page, pageSize: 25 });
  } catch (err) { next(err); }
}

export async function myEarningsLifetimeSummary(req, res, next) {
  try {
    const washer = await getWasherForUser(req.user.id);
    const earnings = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await db.from("washer_earnings").select("booking_id,washer_amount,status,settled_at")
        .eq("washer_id", washer.id).order("created_at", { ascending: true }).range(offset, offset + 999);
      if (error) throw error;
      earnings.push(...(data || []));
      if (!data || data.length < 1000) break;
    }

    const bookingIds = [...new Set(earnings.map(row => row.booking_id).filter(Boolean))];
    const paymentByBooking = new Map();
    for (let offset = 0; offset < bookingIds.length; offset += 500) {
      const { data, error } = await db.from("payments").select("booking_id,payment_method,status")
        .in("booking_id", bookingIds.slice(offset, offset + 500)).order("created_at", { ascending: false });
      if (error) throw error;
      for (const payment of data || []) {
        const previous = paymentByBooking.get(payment.booking_id);
        if (!previous || (payment.status === "paid" && previous.status !== "paid")) paymentByBooking.set(payment.booking_id, payment);
      }
    }

    const totals = earnings.reduce((summary, row) => {
      const amount = Number(row.washer_amount);
      if (!Number.isFinite(amount) || amount < 0) throw new Error("Invalid washer earning amount in database.");
      summary.earned += amount;
      const payment = paymentByBooking.get(row.booking_id);
      if (payment?.status === "paid" && ["cod", "cash"].includes(String(payment.payment_method || "").toLowerCase())) summary.cashReceived += amount;
      else if (row.status === "settled") summary.bankReceived += amount;
      else if (row.status === "pending") summary.awaitingPayout += amount;
      return summary;
    }, { earned: 0, bankReceived: 0, cashReceived: 0, awaitingPayout: 0 });

    for (const key of Object.keys(totals)) totals[key] = Number(totals[key].toFixed(2));
    return res.json({ success: true, ...totals, received: Number((totals.bankReceived + totals.cashReceived).toFixed(2)) });
  } catch (err) { next(err); }
}

export async function myEarningsSummary(req, res, next) {
  try {
    if (typeof req.query.from !== "string" || typeof req.query.to !== "string") {
      throw Object.assign(new Error("A valid single-day earnings range is required."), { status: 400 });
    }
    const from = Date.parse(req.query.from);
    const to = Date.parse(req.query.to);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 25 * 60 * 60 * 1000) {
      throw Object.assign(new Error("A valid single-day earnings range is required."), { status: 400 });
    }

    const washer = await getWasherForUser(req.user.id);
    let earned = 0;
    let pending = 0;
    let settled = 0;
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await db.from("washer_earnings")
        .select("washer_amount,status")
        .eq("washer_id", washer.id)
        .gte("created_at", new Date(from).toISOString())
        .lt("created_at", new Date(to).toISOString())
        .order("created_at", { ascending: true })
        .range(offset, offset + 999);
      if (error) throw error;
      for (const row of data || []) {
        const amount = Number(row.washer_amount);
        if (!Number.isFinite(amount)) throw new Error("Invalid washer earning amount in database.");
        earned += amount;
        if (row.status === "pending") pending += amount;
        if (row.status === "settled") settled += amount;
      }
      if (!data || data.length < 1000) break;
    }

    res.json({
      success: true,
      earned: Number(earned.toFixed(2)),
      pending: Number(pending.toFixed(2)),
      settled: Number(settled.toFixed(2)),
    });
  } catch (err) { next(err); }
}

