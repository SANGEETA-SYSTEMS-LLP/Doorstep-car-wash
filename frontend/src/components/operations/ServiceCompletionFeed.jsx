import { useEffect, useState } from "react";
import { CheckCircle2, RefreshCw } from "lucide-react";
import useApi from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { apiRequest } from "../../api/apiClient";

export default function ServiceCompletionFeed() {
  const { profile } = useAuth();
  const { data, error, loading, refresh } = useApi("/finance/service-completions");
  const [actionError, setActionError] = useState("");
  const [resolvingId, setResolvingId] = useState("");
  const [holdingId, setHoldingId] = useState("");
  useEffect(() => {
    const timer = setInterval(refresh, 30_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const jobs = data?.jobs || [];
  async function resolveDispute(job, action) {
    const promptText = action === "cancel_for_refund"
      ? "Add the Admin review note. The booking will be cancelled and eligible for a captured-payment refund."
      : "Add the Admin review note. The customer will be asked to confirm the service again.";
    const resolutionNote = window.prompt(promptText);
    if (resolutionNote === null) return;
    if (resolutionNote.trim().length < 3) { setActionError("Add a resolution note of at least 3 characters."); return; }
    setResolvingId(job.dispute.id); setActionError("");
    try {
      await apiRequest(`/admin/service-disputes/${job.dispute.id}/release`, {
        method: "POST", body: JSON.stringify({ resolutionNote: resolutionNote.trim(), action }),
      });
      refresh();
    } catch (failure) { setActionError(failure.message || "Unable to resolve this dispute."); }
    finally { setResolvingId(""); }
  }
  async function updatePaymentHold(job) {
    const action = job.payment_hold_at ? "release" : "hold";
    const reason = window.prompt(action === "hold"
      ? "Why should partner earnings for this booking be held?"
      : "Add a note explaining why this payment hold is being released.");
    if (reason === null) return;
    if (reason.trim().length < 3) { setActionError("Add a note of at least 3 characters."); return; }
    setHoldingId(job.id); setActionError("");
    try {
      await apiRequest(`/admin/bookings/${job.id}/payment-hold`, { method: "POST", body: JSON.stringify({ action, reason: reason.trim() }) });
      refresh();
    } catch (failure) { setActionError(failure.message || "Unable to update the payment hold."); }
    finally { setHoldingId(""); }
  }
  return <section aria-labelledby="service-completions-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.15em] text-emerald-700"><CheckCircle2 size={15}/> Washer updates</p>
        <h2 id="service-completions-title" className="mt-1 text-xl font-bold text-slate-950">Washer completed jobs</h2>
        <p className="mt-1 text-sm text-slate-500">Latest services submitted by washers, including supervisor review status.</p>
      </div>
      <button type="button" onClick={refresh} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={15} className={loading ? "animate-spin" : ""}/>Refresh</button>
    </div>
    {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">Unable to load completed jobs: {error}</p>}
    {actionError && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{actionError}</p>}
    {loading && !data ? <p role="status" className="mt-5 text-sm text-slate-500">Loading completed jobs…</p> : jobs.length ? <div className="mt-5 overflow-x-auto">
      <table className="w-full min-w-[920px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-3">Booking</th><th className="px-3 py-3">Washer</th><th className="px-3 py-3">Completed at</th><th className="px-3 py-3">Confirmations</th>{profile?.role !== "supervisor" && <th className="px-3 py-3">Payment and earnings</th>}<th className="px-3 py-3">Review</th></tr></thead>
        <tbody className="divide-y divide-slate-100">{jobs.map(job => <tr key={job.id}>
          <td className="px-3 py-3"><strong className="font-mono text-slate-800">{job.booking_number || job.id}</strong><p className="mt-1 max-w-xs truncate text-xs text-slate-500">{job.service_address || "Address unavailable"}</p></td>
          <td className="px-3 py-3"><span className="font-medium text-slate-800">{job.washer?.name || "Washer not assigned"}</span>{job.washer?.phone && <p className="mt-1 text-xs text-slate-500">{job.washer.phone}</p>}</td>
          <td className="px-3 py-3 text-slate-600">{formatDateTime(job.service_completed_at)}</td>
          <td className="px-3 py-3 text-xs"><p>Washer: {job.service_completed_at ? "Confirmed" : "Pending"}</p><p className="mt-1">Customer: {job.customer_confirmed_at ? "Confirmed" : job.customer_rejected_at ? "Rejected" : "Pending"}</p></td>
          {profile?.role !== "supervisor" && <td className="px-3 py-3 text-xs"><p>Payment: {job.payment ? `Collected · ₹${Number(job.payment.amount || 0).toLocaleString("en-IN")}` : "Not collected"}</p>{job.payment?.id && <p className="mt-1 break-all font-mono text-[10px] text-slate-500">Payment ID: {job.payment.id}</p>}<p className="mt-1">Washer: {job.washer_earning ? `₹${Number(job.washer_earning.washer_amount || 0).toLocaleString("en-IN")} · ${job.washer_earning.status}` : "Awaiting eligibility"}</p><p className="mt-1">Supervisor: {job.supervisor_earning ? `₹${Number(job.supervisor_earning.supervisor_amount || 0).toLocaleString("en-IN")} · ${job.supervisor_earning.status}` : "No commission recorded"}</p><p className="mt-1">Platform: {job.washer_earning ? `₹${Number(job.washer_earning.platform_commission || 0).toLocaleString("en-IN")}` : "Pending calculation"}</p></td>}
          <td className="px-3 py-3">
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${job.status === "disputed" || job.payment_hold_at ? "bg-red-50 text-red-800" : job.status === "service_completed" && !job.service_validated_at ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}>
              {job.status === "disputed" ? "Payment on hold · dispute" : job.payment_hold_at ? "Admin payment hold" : job.status === "service_completed" && !job.service_validated_at ? "Needs supervisor review" : job.service_validated_at ? "Validated · " + job.status.replaceAll("_", " ") : job.status.replaceAll("_", " ")}
            </span>
            {profile?.role !== "supervisor" && job.payment_hold_at && <p className="mt-2 max-w-xs text-xs text-red-800">{job.payment_hold_reason}</p>}
            {profile?.role !== "supervisor" && job.payment_hold_events?.length > 0 && <details className="mt-2 max-w-xs"><summary className="cursor-pointer text-xs font-semibold text-slate-700">Hold history ({job.payment_hold_events.length})</summary><div className="mt-2 space-y-2">{job.payment_hold_events.map(event => <p key={event.id} className="text-[11px] text-slate-600">{event.action} · {formatDateTime(event.created_at)}<br />{event.reason}</p>)}</div></details>}
            {profile?.role === "super_admin" && job.status !== "disputed" && job.status !== "cancelled" && job.status !== "refunded" && <button disabled={holdingId === job.id} onClick={() => updatePaymentHold(job)} className="mt-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50">{holdingId === job.id ? "Saving…" : job.payment_hold_at ? "Release payment hold" : "Hold partner earnings"}</button>}
            {job.dispute?.status === "open" && (
              <>
                <p className="mt-2 max-w-xs text-xs leading-5 text-red-800">{job.dispute.reason}</p>
                {profile?.role === "super_admin" && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button disabled={resolvingId === job.dispute.id} onClick={() => resolveDispute(job, "release_for_confirmation")} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{resolvingId === job.dispute.id ? "Saving…" : "Reopen for customer confirmation"}</button>
                    <button disabled={resolvingId === job.dispute.id} onClick={() => resolveDispute(job, "cancel_for_refund")} className="rounded-lg border border-red-300 px-3 py-2 text-xs font-semibold text-red-800 disabled:opacity-50">Cancel booking for refund</button>
                  </div>
                )}
              </>
            )}
          </td>
        </tr>)}</tbody>
      </table>
    </div> : !error && <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No washer-completed jobs yet.</p>}
  </section>;
}

function formatDateTime(value) {
  if (!value) return "Time unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Time unavailable" : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
