import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../../../api/apiClient";
import useApi from "../../../hooks/useApi";
import FinanceOperations from "./FinanceOperations";

const money = value => `₹${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
const statusTone = { pending: "bg-amber-100 text-amber-900", failed: "bg-red-100 text-red-900", paid: "bg-emerald-100 text-emerald-900", cancelled: "bg-slate-100 text-slate-700" };

export default function ManualPayouts({ historyOnly = false }) {
  const [filters, setFilters] = useState({ status: historyOnly ? "" : "pending", transactionStatus: "", recipientType: "", bookingId: "", paymentMethod: "", transactionReference: "", from: "", to: "", search: "" });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState({ paymentMethod: "upi", transactionReference: "", paymentDate: localToday(), status: "successful", notes: "", proof: null, transferConfirmed: false });
  const [busy, setBusy] = useState(false);
  const [approvingId, setApprovingId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const params = useMemo(() => {
    const q = new URLSearchParams({ page: String(page) });
    Object.entries(filters).forEach(([key,value]) => { if (value) q.set(key,value); });
    return `/finance/manual-payouts?${q.toString()}`;
  }, [filters,page]);
  const { data, error: loadError, loading, refresh } = useApi(params);
  const { data: approvalData, error: approvalError, loading: approvalLoading, refresh: refreshApprovals } = useApi("/finance/payout-approval-requests");
  const rows = data?.rows || [];

  function changeFilter(key,value) { setPage(1); setFilters(prev => ({ ...prev,[key]:value })); }
  async function showDetails(row) {
    setError("");
    try { const detail = await apiRequest(`/finance/manual-payouts/${row.id}`); setSelected({ ...detail.payout, audit: detail.audit || [] }); }
    catch (failure) { setError(failure.message || "Unable to load payout details."); }
  }
  async function cancelPayout(row) {
    const reason = window.prompt("Why is this unpaid payout being cancelled?");
    if (reason === null) return;
    if (reason.trim().length < 3) { setError("Add a cancellation reason of at least 3 characters."); return; }
    setError(""); setMessage("");
    try { await apiRequest(`/finance/manual-payouts/${row.id}/status`,{method:"PATCH",body:JSON.stringify({status:"cancelled",reason:reason.trim()})}); setMessage("Payout cancelled and recorded in audit history."); refresh(); }
    catch (failure) { setError(failure.message || "Unable to cancel payout."); }
  }
  async function approveBooking(booking) {
    if (!window.confirm(`Approve service completion and generate eligible manual payouts for booking ${booking.booking_number || booking.id}?`)) return;
    const notes = window.prompt("Optional Admin approval note", "Service completion and payment verified.");
    if (notes === null) return;
    setApprovingId(booking.id); setError(""); setMessage("");
    try {
      const result = await apiRequest(`/finance/payout-approval-requests/${booking.id}/approve`,{method:"POST",body:JSON.stringify({notes})});
      setMessage(`Service approved · ${result.payout_count} recipient payout record(s) generated.`);
      refreshApprovals(); refresh();
    } catch (failure) { setError(failure.message || "Unable to approve this service."); }
    finally { setApprovingId(""); }
  }
  async function recordPayment(event) {
    event.preventDefault();
    if (!selected || busy || (form.status === "successful" && !form.transferConfirmed)) return;
    setBusy(true); setError(""); setMessage("");
    const body = new FormData();
    body.set("paymentMethod",form.paymentMethod);
    body.set("transactionReference",form.transactionReference.trim());
    body.set("amount",String(selected.amount));
    body.set("paymentDate",new Date(`${form.paymentDate}T12:00:00`).toISOString());
    body.set("status",form.status);
    body.set("notes",form.notes);
    if (form.proof) body.set("proof",form.proof);
    try {
      await apiRequest(`/finance/manual-payouts/${selected.id}/transactions`,{method:"POST",body});
      setMessage(form.status === "successful" ? "Manual payout recorded as paid." : "Failed transfer attempt recorded. This payout can be retried.");
      setSelected(null); setForm({ paymentMethod:"upi",transactionReference:"",paymentDate:localToday(),status:"successful",notes:"",proof:null,transferConfirmed:false }); refresh();
    } catch (failure) { setError(failure.message || "Unable to record payout."); }
    finally { setBusy(false); }
  }
  async function exportCsv() {
    setError("");
    try {
      const q = new URLSearchParams();
      Object.entries(filters).forEach(([key,value]) => { if (value) q.set(key,value); });
      const csv = await apiRequest(`/finance/manual-payouts/export?${q.toString()}`,{responseType:"text"});
      const url = URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
      const a = document.createElement("a"); a.href=url; a.download="payout-history.csv"; a.click(); URL.revokeObjectURL(url);
    } catch (failure) { setError(failure.message || "Unable to export payout history."); }
  }
  const summary = data?.summary || {};

  return <main className="mx-auto max-w-7xl space-y-6">
    <header><p className="text-xs font-bold uppercase tracking-[0.16em] text-green-700">Accounts · Admin</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{historyOnly ? "Payout History" : "Payout Management"}</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Manage Washer and Supervisor transfers and customer refunds from this page. Partner transfers are made manually through bank or UPI; eligible customer refunds are submitted through Razorpay.</p>
      <nav className="mt-4 flex flex-wrap gap-2"><Link className={`rounded-lg px-3 py-2 text-sm font-semibold ${!historyOnly?"bg-green-700 text-white":"border border-slate-300 text-slate-700"}`} to="/admin/payouts">Pending payouts</Link><Link className={`rounded-lg px-3 py-2 text-sm font-semibold ${historyOnly?"bg-green-700 text-white":"border border-slate-300 text-slate-700"}`} to="/admin/payout-history">Payout history</Link></nav>
    </header>
    {!historyOnly&&<section className="rounded-2xl border border-green-200 bg-green-50 p-4 sm:p-5" aria-labelledby="payout-howto">
      <h2 id="payout-howto" className="font-bold text-green-950">How to pay a washer or supervisor</h2>
      <ol className="mt-2 grid gap-2 text-sm leading-5 text-green-950 sm:grid-cols-3">
        <li><strong>1. Approve the completed service</strong> above. This creates the eligible payout records.</li>
        <li><strong>2. Send the listed amount</strong> to the recipient using your bank or UPI app and their registered payout details.</li>
        <li><strong>3. Select “Pay …”</strong> on that payout, then enter the real UTR/transaction ID to record it here.</li>
      </ol>
      <p className="mt-3 text-xs text-green-900">WashNow records and tracks partner payouts; this page does not transfer money automatically.</p>
    </section>}
    {(loadError || error || message) && <p role={error||loadError?"alert":"status"} className={`rounded-xl border p-4 text-sm ${error||loadError?"border-red-200 bg-red-50 text-red-800":"border-emerald-200 bg-emerald-50 text-emerald-900"}`}>{error || loadError || message}</p>}
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Payout totals">
      {[["Pending payouts",summary.pending], ["Paid payouts",summary.paid], ["Failed payouts",summary.failed], ["Washer pending",summary.washerPending], ["Supervisor pending",summary.supervisorPending], ["Washer / supervisor paid",`${money(summary.washerPaid)} / ${money(summary.supervisorPaid)}`]].map(([label,value])=><article key={label} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-xl font-bold text-slate-950">{typeof value === "number"?money(value):value || money(0)}</p></article>)}
    </section>
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="font-bold text-slate-900">Search and filters</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-semibold text-slate-600">Search booking / recipient / payout<input value={filters.search} onChange={e=>changeFilter("search",e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 p-2.5 text-sm font-normal" /></label>
        <label className="text-xs font-semibold text-slate-600">Status<select value={filters.status} onChange={e=>changeFilter("status",e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm font-normal"><option value="">All statuses</option>{["pending","paid","failed","cancelled"].map(x=><option key={x} value={x}>{x}</option>)}</select></label>
        <label className="text-xs font-semibold text-slate-600">Transfer result<select value={filters.transactionStatus} onChange={e=>changeFilter("transactionStatus",e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm font-normal"><option value="">All attempts</option><option value="successful">Successful attempt</option><option value="failed">Failed attempt</option></select></label>
        <label className="text-xs font-semibold text-slate-600">Recipient type<select value={filters.recipientType} onChange={e=>changeFilter("recipientType",e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm font-normal"><option value="">All recipients</option><option value="washer">Washer</option><option value="supervisor">Supervisor</option></select></label>
        <label className="text-xs font-semibold text-slate-600">Booking ID (UUID)<input value={filters.bookingId} onChange={e=>changeFilter("bookingId",e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 p-2.5 text-sm font-normal" /></label>
        <label className="text-xs font-semibold text-slate-600">Payment method<select value={filters.paymentMethod} onChange={e=>changeFilter("paymentMethod",e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm font-normal"><option value="">All methods</option><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option></select></label>
        <label className="text-xs font-semibold text-slate-600">UTR / transaction reference<input value={filters.transactionReference} onChange={e=>changeFilter("transactionReference",e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 p-2.5 text-sm font-normal" /></label>
        <label className="text-xs font-semibold text-slate-600">From date<input type="date" value={filters.from} onChange={e=>changeFilter("from",e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 p-2.5 text-sm font-normal" /></label>
        <label className="text-xs font-semibold text-slate-600">To date<input type="date" value={filters.to} onChange={e=>changeFilter("to",e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 p-2.5 text-sm font-normal" /></label>
      </div>
      <button type="button" onClick={exportCsv} className="mt-4 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Export filtered history to CSV</button>
    </section>
    {!historyOnly&&<section className="overflow-hidden rounded-2xl border border-amber-200 bg-white">
      <div className="border-b border-amber-100 bg-amber-50 p-4 sm:p-5"><h2 className="font-bold text-amber-950">Completed services awaiting Admin payout approval</h2><p className="mt-1 text-sm text-amber-900">Review both confirmations, the captured payment and earnings before approving. No payout records are generated until you approve the booking.</p></div>
      {approvalError&&<p role="alert" className="p-4 text-sm text-red-800">{approvalError}</p>}
      {approvalLoading&&!approvalData?<p role="status" className="p-4 text-sm text-slate-500">Loading approval requests…</p>:!approvalData?.rows?.length?<p className="p-4 text-sm text-slate-500">No completed bookings are waiting for payout approval.</p>:<div className="divide-y divide-slate-100">{approvalData.rows.map(booking=><article key={booking.id} className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5"><div><p className="font-semibold text-slate-900">Booking {booking.booking_number||booking.id}</p><p className="mt-1 text-sm text-slate-600">Washer: {booking.washer.name} · {money(booking.washer.amount)}</p><p className="mt-1 text-sm text-slate-600">Supervisor: {booking.supervisor?`${booking.supervisor.name} · ${money(booking.supervisor.amount)}`:"Not eligible for this booking"}</p><p className="mt-1 text-xs text-slate-500">Service completed and validated · Customer confirmed · Razorpay payment captured</p></div><button type="button" disabled={Boolean(approvingId)} onClick={()=>approveBooking(booking)} className="rounded-lg bg-amber-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{approvingId===booking.id?"Approving…":"Approve completion"}</button></article>)}</div>}
    </section>}
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 p-4 sm:p-5"><h2 className="font-bold text-slate-900">{historyOnly?"All payout records":"Payouts awaiting admin action"}</h2><p className="mt-1 text-sm text-slate-500">{data?.count || 0} record(s) · failed attempts can be retried after a new transfer.</p></div>
      {loading&&!data?<p role="status" className="p-5 text-sm text-slate-500">Loading payouts…</p>:!rows.length?<p className="p-5 text-sm text-slate-500">No payouts match these filters.</p>:<div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Booking / recipient</th><th className="px-4 py-3">Recipient</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Last transaction</th><th className="px-4 py-3">Action</th></tr></thead><tbody className="divide-y divide-slate-100">{rows.map(row=>{const tx=row.transactions?.[0]; return <tr key={row.id}>
        <td className="px-4 py-3"><strong>{row.booking?.booking_number || row.booking_id}</strong><p className="mt-1 font-mono text-[10px] text-slate-500">Payout {row.id}</p></td>
        <td className="px-4 py-3">{row.recipient?.full_name || "Name unavailable"}<p className="mt-1 text-xs capitalize text-slate-500">{row.recipient_type}</p></td>
        <td className="px-4 py-3 font-semibold">{money(row.amount)}</td>
        <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone[row.status]}`}>{row.status}</span></td>
        <td className="px-4 py-3">{tx?<><span className="font-mono text-xs">{tx.transaction_reference}</span><p className="mt-1 text-xs text-slate-500">{tx.status} · {new Date(tx.payment_date).toLocaleDateString("en-IN")} · {tx.payment_method.replace("_"," ")}</p>{tx.proof_url&&<a className="text-xs font-semibold text-green-800 underline" href={tx.proof_url} target="_blank" rel="noreferrer">View proof</a>}</>:<span className="text-xs text-slate-400">No attempt recorded</span>}</td>
        <td className="px-4 py-3">{!historyOnly&&["pending","failed"].includes(row.status)?<div className="flex flex-wrap gap-2"><button type="button" onClick={()=>{setSelected(row);setError("");}} className="rounded-lg bg-green-700 px-3 py-2 text-xs font-bold text-white">Pay {row.recipient_type === "supervisor" ? "supervisor" : "washer"}</button><button type="button" onClick={()=>cancelPayout(row)} className="rounded-lg border border-red-300 px-3 py-2 text-xs font-semibold text-red-800">Cancel</button></div>:<button type="button" onClick={()=>showDetails(row)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">Details</button>}
        {row.transactions?.length>1&&<p className="mt-1 text-[11px] text-slate-500">{row.transactions.length} attempts</p>}</td>
      </tr>})}</tbody></table></div>}
      <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm"><button disabled={page<=1} onClick={()=>setPage(p=>p-1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">Previous</button><span>Page {page}</span><button disabled={page*25>=(data?.count||0)} onClick={()=>setPage(p=>p+1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">Next</button></div>
    </section>
    {selected&&<div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setSelected(null);}}><section role="dialog" aria-modal="true" aria-labelledby="manual-payout-title" className="my-auto max-h-[95vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6">
      <div className="flex items-start justify-between gap-4"><div><h2 id="manual-payout-title" className="text-xl font-bold text-slate-950">{selected.status==="paid"?"Payout details":`Pay ${selected.recipient_type === "supervisor" ? "supervisor" : "washer"}`}</h2><p className="mt-1 text-sm text-slate-500">{selected.booking?.booking_number||selected.booking_id} · {selected.recipient?.full_name||"Recipient"} ({selected.recipient_type}) · {money(selected.amount)}</p></div><button type="button" disabled={busy} onClick={()=>setSelected(null)} className="rounded-lg border px-3 py-1.5 text-sm">Close</button></div>
      {selected.status!=="paid"&&<p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-5 text-amber-950">First make the bank/UPI transfer outside WashNow to the recipient’s registered payout details. Then enter the actual UTR below. Saving this form records the transfer; it does not send money.</p>}
      {selected.status==="paid"?<div className="mt-5 space-y-3">{selected.transactions?.map(tx=><article key={tx.id} className="rounded-xl border border-slate-200 p-4"><p className="font-semibold">{tx.status} · {tx.payment_method.replace("_"," ")} · {money(tx.amount)}</p><p className="mt-1 font-mono text-sm">{tx.transaction_reference}</p><p className="mt-1 text-xs text-slate-500">{new Date(tx.payment_date).toLocaleString("en-IN")} · recorded by {tx.recorded_by_profile?.full_name||"Admin"}</p>{tx.notes&&<p className="mt-2 text-sm">{tx.notes}</p>}{tx.proof_url&&<a href={tx.proof_url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold text-green-800 underline">View payment proof</a>}</article>)}</div>:<form onSubmit={recordPayment} className="mt-5 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold text-slate-700">Payment method<select required value={form.paymentMethod} onChange={e=>setForm({...form,paymentMethod:e.target.value})} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2.5"><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option></select></label>
        <label className="text-sm font-semibold text-slate-700">Payout amount<input readOnly value={money(selected.amount)} className="mt-1 block w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5" /></label>
        <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Transaction ID / UTR {form.status==="successful"?"(required)":"(optional for a failed attempt)"}<input required={form.status==="successful"} minLength={form.transactionReference?3:undefined} maxLength={120} value={form.transactionReference} onChange={e=>setForm({...form,transactionReference:e.target.value})} className="mt-1 block w-full rounded-lg border border-slate-300 p-2.5" /></label>
        <label className="text-sm font-semibold text-slate-700">Payment date<input required type="date" value={form.paymentDate} onChange={e=>setForm({...form,paymentDate:e.target.value})} className="mt-1 block w-full rounded-lg border border-slate-300 p-2.5" /></label>
        <label className="text-sm font-semibold text-slate-700">Transfer result<select value={form.status} onChange={e=>setForm({...form,status:e.target.value,transferConfirmed:false})} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2.5"><option value="successful">Successful</option><option value="failed">Failed</option></select></label>
        <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Payment proof (optional, JPG/PNG/PDF up to 5 MB)<input type="file" accept="image/jpeg,image/png,application/pdf" onChange={e=>setForm({...form,proof:e.target.files?.[0]||null})} className="mt-1 block w-full rounded-lg border border-slate-300 p-2.5 text-sm" /></label>
        <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Admin notes (optional)<textarea maxLength={1000} rows={2} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} className="mt-1 block w-full rounded-lg border border-slate-300 p-2.5" /></label>
        {form.status==="successful"&&<label className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950 sm:col-span-2"><input type="checkbox" checked={form.transferConfirmed} onChange={e=>setForm({...form,transferConfirmed:e.target.checked})} required className="mt-0.5" />I confirm I completed this transfer outside the application and entered the real transaction reference.</label>}
        {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800 sm:col-span-2">{error}</p>}
        <button disabled={busy|| (form.status==="successful"&&!form.transferConfirmed)} className="rounded-lg bg-green-700 px-4 py-3 font-bold text-white disabled:opacity-50 sm:col-span-2">{busy?"Saving transaction…":form.status==="successful"?"Record transfer as paid":"Record failed attempt"}</button>
      </form>}
      {selected.status!=="paid"&&selected.transactions?.length>0&&<div className="mt-5 border-t pt-4"><h3 className="font-semibold">Previous attempts</h3>{selected.transactions.map(tx=><p key={tx.id} className="mt-2 text-sm text-slate-600">{tx.status} · {tx.transaction_reference} · {new Date(tx.payment_date).toLocaleDateString("en-IN")}</p>)}</div>}
      {selected.audit?.length>0&&<div className="mt-5 border-t pt-4"><h3 className="font-semibold">Audit history</h3>{selected.audit.map(item=><p key={item.id} className="mt-2 text-sm text-slate-600">{item.action.replaceAll("_"," ")} · {item.admin?.full_name||"System"} · {new Date(item.created_at).toLocaleString("en-IN")}{item.remarks?` · ${item.remarks}`:""}</p>)}</div>}
    </section></div>}
    <FinanceOperations />
  </main>;
}
