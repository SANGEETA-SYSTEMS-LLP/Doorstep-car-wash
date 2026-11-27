import { supabaseAdmin as db } from "../../config/supabase.js";
import { fields, invalid } from "./financeAccess.js";

export async function listOperations(req, res, next) {
  try {
    const page = Number(req.query.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw invalid("Invalid page.");
    const kind = req.query.kind;
    if (kind && kind !== "refund") throw invalid("Only customer refund operations are listed here. Use the manual payout history for partner transfers.");
    const query = db.from("finance_operations").select(fields, { count: "exact" }).eq("kind", "refund").order("created_at", { ascending: false }).range((page-1)*25,page*25-1);
    const { data, error, count } = await query;
    if (error) throw error;
    const paymentIds = [...new Set((data || []).filter(row => row.kind === "refund").map(row => row.payment_id).filter(Boolean))];
    const paymentsResult = paymentIds.length ? await db.from("payments").select("id,customer_id").in("id", paymentIds) : { data: [], error: null };
    if (paymentsResult.error) throw paymentsResult.error;
    const customerIds = [...new Set((paymentsResult.data || []).map(row => row.customer_id).filter(Boolean))];
    const customersResult = customerIds.length ? await db.from("customers").select("id,user_id").in("id", customerIds) : { data: [], error: null };
    if (customersResult.error) throw customersResult.error;
    const users = [...new Set((customersResult.data || []).map(row => row.user_id).filter(Boolean))];
    const profileResult = users.length ? await db.from("profiles").select("id,full_name,phone").in("id", users) : { data: [], error: null };
    if (profileResult.error) throw profileResult.error;
    const customerByPaymentId = new Map((paymentsResult.data || []).map(payment => [payment.id, (customersResult.data || []).find(customer => customer.id === payment.customer_id)]));
    const profileById = new Map((profileResult.data || []).map(row => [row.id, row]));
    res.json({ rows: (data || []).map(row => {
      const safeRow = row;
      const customerProfile = profileById.get(customerByPaymentId.get(row.payment_id)?.user_id) || {};
      return { ...safeRow, customer_name: customerProfile.full_name || "Name not provided",
        customer_phone: customerProfile.phone || null, payment_method: "Razorpay refund",
        payment_status: row.status, payment_date: row.processed_at || null };
    }), count, page });
  } catch (error) { next(error); }
}

