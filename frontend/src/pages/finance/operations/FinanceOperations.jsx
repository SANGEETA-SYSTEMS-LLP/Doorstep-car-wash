import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import useApi from "../../../hooks/useApi";
import { apiRequest } from "../../../api/apiClient";
import OperationHistory from "./OperationHistory";

const inputClass = "w-full rounded-lg border border-slate-300 bg-white p-3 text-sm outline-none focus:border-green-500 focus:ring-2 focus:ring-green-100";
const money = paise => `₹${(Number(paise || 0) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function FinanceOperations() {
  const [refundPage, setRefundPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [refundTarget, setRefundTarget] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundDraft, setRefundDraft] = useState(null);
  const [selectedFailureReport, setSelectedFailureReport] = useState(null);
  const { data: refundOperations, error: refundOperationsError, refresh: refundOperationsRefresh } = useApi(`/finance/operations?kind=refund&page=${refundPage}`);
  const { data: failureData, error: failureError, refresh: failureRefresh } = useApi("/finance/service-failure-reports");
  const pageError = failureError;

  useEffect(() => {
    const timer = setInterval(() => { refundOperationsRefresh(); failureRefresh(); }, 30000);
    return () => clearInterval(timer);
  }, [refundOperationsRefresh, failureRefresh]);

  async function perform(path, body, method = "POST") {
    setBusy(true);
    setMessage("");
    try {
      const result = await apiRequest(path, { method, body: JSON.stringify(body) });
      setMessage(`Saved${result.status ? ` · ${result.status}` : ""}.`);
      refundOperationsRefresh();
      failureRefresh();
      return result;
    } catch (requestError) {
      setMessage(requestError.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submitOperation(event, kind) {
    event.preventDefault();
    const draft = refundDraft;
    if (draft) {
      if (await perform("/finance/operations", { ...draft, ...(selectedFailureReport ? { serviceFailureReportId: selectedFailureReport.id } : {}) })) {
        setRefundDraft(null); setRefundTarget(""); setRefundAmount(""); setRefundReason("");
        setSelectedFailureReport(null);
      }
      return;
    }
    const request = {
      id: crypto.randomUUID(),
      kind,
      targetId: refundTarget,
      amount: refundAmount,
      reason: refundReason.trim(),
    };
    const result = await perform("/finance/operations", { ...request, prepareOnly: true });
    if (result) {
      const prepared = { ...request, amountPaise: result.amountPaise };
      setRefundDraft(prepared);
    }
  }

  function reviewServiceFailure(report) {
    if (busy || refundDraft || !report.payment) return;
    setSelectedFailureReport(report);
    setRefundTarget(report.payment.id);
    setRefundAmount(Number(report.payment.amount).toFixed(2));
    setRefundReason(`Paid service incomplete · ${report.reason}`.slice(0, 500));
    document.getElementById("customer-refunds-heading")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const pagination = (currentPage, setCurrentPage, records) => <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-4"><button type="button" disabled={currentPage === 1} onClick={() => setCurrentPage(value => value - 1)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-40">Previous</button><span className="text-xs text-slate-500">Page {currentPage} · {records?.count || 0} records</span><button type="button" disabled={!records || currentPage * 25 >= records.count} onClick={() => setCurrentPage(value => value + 1)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-40">Next</button></div>;

  return <section id="customer-refunds" className="space-y-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-6">
    <header><p className="text-xs font-bold uppercase tracking-[0.16em] text-green-700">Customer money back</p><h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-950">Customer refunds</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Review refund requests and service failure reports, submit eligible Razorpay refunds, and track their status here.</p></header>
    {(pageError || message) && <p role={pageError ? "alert" : "status"} className={`rounded-xl border p-4 text-sm ${pageError ? "border-red-200 bg-red-50 text-red-800" : "border-slate-200 bg-white text-slate-700"}`}>{message || pageError}</p>}

    <section aria-labelledby="customer-refunds-heading" className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <div className="flex items-start gap-3"><span className="rounded-xl bg-green-50 p-2.5 text-green-700"><RotateCcw size={20} aria-hidden="true" /></span><div><h3 id="customer-refunds-heading" className="text-lg font-bold text-slate-950">Review a refund</h3><p className="mt-1 text-sm text-slate-600">Submit eligible refunds against Razorpay payments.</p></div></div>
      <div className="overflow-hidden rounded-xl border border-amber-200 bg-white"><div className="border-b border-amber-100 bg-amber-50 p-5"><h3 className="font-bold text-amber-950">Paid service not completed</h3><p className="mt-1 text-sm text-amber-900">Washer reports awaiting accountant review. Confirm the reason, then review and submit a customer refund.</p></div>
        {!failureError && !failureData?.reports?.length && <p className="p-5 text-sm text-slate-500">No paid incomplete-service reports need review.</p>}
        {(failureData?.reports || []).map(report => <article key={report.id} className="grid gap-3 border-b border-slate-100 p-5 last:border-0 md:grid-cols-[1fr_auto] md:items-center"><div><div className="flex flex-wrap items-center gap-2"><strong className="text-slate-900">Booking {report.booking?.booking_number || report.booking_id}</strong><span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">{report.status.replaceAll("_", " ")}</span></div><p className="mt-2 text-sm text-slate-700"><strong>Reason:</strong> {report.reason}</p><p className="mt-1 text-sm text-slate-600">Customer: {report.customer_name}{report.customer_phone ? ` · ${report.customer_phone}` : ""} · Washer: {report.washer_name}</p><p className="mt-1 text-sm text-slate-600">Payment captured: {money(Math.round(Number(report.payment?.amount || 0) * 100))} · {report.booking?.status?.replaceAll("_", " ") || "status unavailable"}</p><p className="mt-1 text-sm text-slate-600">Customer fallback refund account: {report.refund_account_label || "Not provided · refund returns to original payment method"}</p></div><button type="button" disabled={busy || Boolean(refundDraft) || !report.payment} onClick={() => reviewServiceFailure(report)} className="rounded-lg bg-amber-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Review refund</button></article>)}
      </div>
      <form onSubmit={event => submitOperation(event, "refund")} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-2">
        <div className="md:col-span-2"><h3 className="font-bold text-slate-900">Review customer refund</h3><p className="mt-1 text-sm text-slate-500">Check the amount and reason before submitting. Provider confirmation updates the final status.{selectedFailureReport ? ` · Failure report for booking ${selectedFailureReport.booking?.booking_number || selectedFailureReport.booking_id}` : ""}</p></div>
        <label className="text-sm font-medium text-slate-700">Payment record UUID<input required disabled={!!refundDraft} className={`${inputClass} mt-1.5`} value={refundTarget} onChange={event => setRefundTarget(event.target.value)} /></label>
        <label className="text-sm font-medium text-slate-700">Refund amount (INR)<input required disabled={!!refundDraft} type="number" min="1" step="0.01" className={`${inputClass} mt-1.5`} value={refundAmount} onChange={event => setRefundAmount(event.target.value)} /></label>
        <label className="text-sm font-medium text-slate-700 md:col-span-2">Reason<input required minLength={3} maxLength={500} disabled={!!refundDraft} className={`${inputClass} mt-1.5`} value={refundReason} onChange={event => setRefundReason(event.target.value)} /></label>
        {refundDraft && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-900 md:col-span-2">Review: customer refund · {refundDraft.targetId} · {money(refundDraft.amountPaise)}. Confirm sends this refund request to Razorpay.</p>}
        <button disabled={busy || !refundTarget} className="rounded-lg bg-green-700 p-3 font-bold text-white disabled:opacity-50">{busy ? "Processing…" : refundDraft ? "Confirm and submit refund" : "Review refund"}</button>
        {refundDraft && <button type="button" disabled={busy} onClick={async () => { if (await perform(`/finance/operations/${refundDraft.id}/cancel`, {})) setRefundDraft(null); }} className="rounded-lg border border-slate-300 p-3 text-sm font-semibold text-slate-700">Cancel draft</button>}
      </form>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="border-b border-slate-100 p-5"><h3 className="font-bold text-slate-900">Refund history</h3><p className="mt-1 text-sm text-slate-500">Refund amount, payment reference, processing date, and provider status.</p></div>{refundOperationsError && <p role="alert" className="p-4 text-sm text-red-700">{refundOperationsError}</p>}<OperationHistory rows={refundOperations?.rows} busy={busy} perform={perform} />{pagination(refundPage, setRefundPage, refundOperations)}</div>
    </section>
  </section>;
}
