import { supabaseAdmin as db } from "../../config/supabase.js";

export async function getMySupervisorEarnings(req, res, next) {
  try {
    if (req.profile?.role !== "supervisor" || req.profile?.is_active === false) {
      return res.status(403).json({ message: "Active supervisor access required." });
    }
    const { data: earnings, error } = await db.from("supervisor_earnings")
      .select("id,booking_id,washer_id,gross_amount,platform_fee_amount,gst_amount,commission_base_amount,supervisor_amount,commission_percent,status,settled_at,created_at")
      .eq("supervisor_id", req.user.id).order("created_at", { ascending: false }).limit(500);
    if (error) throw error;
    const rows = earnings || [];
    const bookingIds = [...new Set(rows.map(row => row.booking_id).filter(Boolean))];
    const earningIds = [...new Set(rows.map(row => row.id).filter(Boolean))];
    const [bookingResult, payoutResult] = await Promise.all([
      bookingIds.length ? db.from("bookings").select("id,booking_number,status,customer_confirmed_at").in("id", bookingIds) : { data: [], error: null },
      earningIds.length ? db.from("partner_payouts").select("id,earning_id,status,paid_at").eq("recipient_id", req.user.id).eq("recipient_type", "supervisor").in("earning_id", earningIds) : { data: [], error: null },
    ]);
    if (bookingResult.error) throw bookingResult.error;
    if (payoutResult.error) throw payoutResult.error;
    const bookings = new Map((bookingResult.data || []).map(row => [row.id, row]));
    const payoutRows = payoutResult.data || [];
    const payoutIds = payoutRows.map(row => row.id);
    const { data: transactions, error: transactionError } = payoutIds.length
      ? await db.from("payout_transactions").select("payout_id,status,payment_method,transaction_reference,payment_date").in("payout_id", payoutIds).order("created_at", { ascending: false })
      : { data: [], error: null };
    if (transactionError) throw transactionError;
    const transactionByPayout = new Map();
    for (const transaction of transactions || []) if (!transactionByPayout.has(transaction.payout_id)) transactionByPayout.set(transaction.payout_id, transaction);
    const payouts = new Map(payoutRows.map(payout => [payout.earning_id, {
      id: payout.id, status: payout.status, processed_at: payout.paid_at,
      payment_method: transactionByPayout.get(payout.id)?.payment_method || null,
      transaction_reference: transactionByPayout.get(payout.id)?.transaction_reference || null,
      transaction_status: transactionByPayout.get(payout.id)?.status || null,
    }]));
    const enriched = rows.map(row => ({ ...row, booking: bookings.get(row.booking_id) || null, payout: payouts.get(row.id) || null }));
    const summary = rows.reduce((total, row) => {
      const amount = Number(row.supervisor_amount) || 0;
      total.earned += amount;
      if (row.status === "pending") total.available += amount;
      else if (row.status === "settled") total.paid += amount;
      else if (row.status === "held") total.held += amount;
      return total;
    }, { earned: 0, available: 0, paid: 0, held: 0 });
    for (const key of Object.keys(summary)) summary[key] = Number(summary[key].toFixed(2));
    return res.json({ success: true, summary, rows: enriched });
  } catch (error) { return next(error); }
}
