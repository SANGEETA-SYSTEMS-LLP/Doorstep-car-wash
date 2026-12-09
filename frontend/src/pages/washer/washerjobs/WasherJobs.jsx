import { useState } from "react";
import { BriefcaseBusiness, CheckCircle2, Clock3, RefreshCw, Send } from "lucide-react";
import { useNavigate, useOutletContext } from "react-router-dom";
import WasherBookingCard from "../../../components/washer/WasherBookingCard";
import { isActiveWasherJob, isCompletedWasherJob, getWasherJob, toActiveJob } from "../../../services/washer/washerWorkspaceService";
import { acceptAssignment, rejectAssignment } from "../../../services/booking/assignmentService";
import { useWasher } from "../../../context/WasherContext";
import MonthlyWashWorkflowCard from "../../../components/washer/MonthlyWashWorkflowCard";

const filters = [
  { label: "All jobs", key: "All", icon: BriefcaseBusiness },
  { label: "New requests", key: "Requests", icon: Send },
  { label: "Active", key: "Active", icon: Clock3 },
  { label: "Completed", key: "Completed", icon: CheckCircle2 },
];

export default function WasherJobs() {
  const navigate = useNavigate();
  const { acceptJob, updateJobStatus } = useWasher();
  const { data, loading, error, errorStatus, refresh } = useOutletContext();
  const [filter, setFilter] = useState("All");
  const [busy, setBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const allJobs = (data?.jobs || []).filter(Boolean);
  const assignments = (data?.assignments || []).filter(offer => offer?.booking);
  const monthlyVisits = (data?.monthlyVisits || []).filter(visit => visit?.booking);
  const requestJobs = assignments.map(offer => ({ ...offer.booking, assignment: offer }));
  const jobs = filter === "Requests" ? requestJobs : filter === "All"
    ? [...requestJobs, ...allJobs]
    : allJobs.filter(job => filter === "Active" ? isActiveWasherJob(job) : isCompletedWasherJob(job));
  const visibleMonthlyVisits = filter === "All" ? monthlyVisits
    : filter === "Requests" ? monthlyVisits.filter(visit => visit.status === "assigned")
      : filter === "Active" ? monthlyVisits.filter(visit => !["assigned", "completed"].includes(visit.status))
        : filter === "Completed" ? monthlyVisits.filter(visit => visit.status === "completed") : [];
  const counts = {
    All: allJobs.length + assignments.length + monthlyVisits.length,
    Requests: assignments.length + monthlyVisits.filter(visit => visit.status === "assigned").length,
    Active: allJobs.filter(isActiveWasherJob).length + monthlyVisits.filter(visit => !["assigned", "completed"].includes(visit.status)).length,
    Completed: allJobs.filter(isCompletedWasherJob).length + monthlyVisits.filter(visit => visit.status === "completed").length,
  };

  async function respond(offer, accepted) {
    if (busy) return;
    setBusy(offer.id);
    setActionError("");
    try {
      if (accepted) {
        await acceptAssignment(offer.id);
        const { booking } = await getWasherJob(offer.booking_id);
        acceptJob(toActiveJob(booking));
        updateJobStatus(booking.status);
        refresh();
        navigate("/washer/jobs/" + booking.id);
      } else {
        await rejectAssignment(offer.id);
        refresh();
      }
    } catch (err) {
      setActionError(err.message || "Unable to update this request.");
    } finally {
      setBusy("");
    }
  }

  return <main className="mx-auto max-w-7xl space-y-7 p-5 lg:p-8">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-green-700">Washer partner workspace</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">My jobs</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Your assigned services, schedules, customer details, and the next step for every wash.</p>
      </div>
      <button type="button" onClick={refresh} disabled={loading} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60">
        <RefreshCw size={16} className={loading ? "animate-spin" : ""} />Refresh jobs
      </button>
    </header>

    <section aria-label="Filter jobs" className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
      {filters.map(({ label, key, icon: Icon }) => <button
        key={key}
        type="button"
        aria-pressed={filter === key}
        onClick={() => setFilter(key)}
        className={"inline-flex min-h-10 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition " + (filter === key ? "bg-green-800 text-white shadow-sm" : "text-slate-600 hover:bg-slate-50 hover:text-slate-950")}
      >
        <Icon size={16} />{label}<span className={"rounded-full px-2 py-0.5 text-xs tabular-nums " + (filter === key ? "bg-white/15 text-white" : "bg-slate-100 text-slate-500")}>{counts[key]}</span>
      </button>)}
    </section>

    {(error || actionError) && <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
      <p className="font-semibold">{actionError || error}</p>
      {errorStatus === 403 && <p className="mt-1">Ask your supervisor to confirm this account has the washer role and an active washer profile.</p>}
      <button type="button" onClick={refresh} className="mt-3 font-semibold underline">Try again</button>
    </div>}

    {loading && !allJobs.length && !monthlyVisits.length && <div role="status" className="grid gap-5 md:grid-cols-2">
      <span className="sr-only">Loading jobs</span>
      {[0, 1].map(item => <div key={item} className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />)}
    </div>}

    {!loading && !error && (jobs.length > 0 || visibleMonthlyVisits.length > 0) && <div className="grid items-start gap-5 xl:grid-cols-2">
      {jobs.map(booking => {
        const assignment = booking.assignment;
        return <WasherBookingCard key={booking.id} booking={booking} assignment={assignment} busy={busy === assignment?.id} onAccept={assignment ? () => respond(assignment, true) : undefined} onReject={assignment ? () => respond(assignment, false) : undefined} />;
      })}
      {visibleMonthlyVisits.map(visit => <MonthlyWashWorkflowCard key={`monthly-${visit.id}`} visit={visit} onUpdated={refresh} />)}
    </div>}

    {!loading && !error && !jobs.length && !visibleMonthlyVisits.length && <section className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-green-50 text-green-700"><BriefcaseBusiness size={24} /></span>
      <h2 className="mt-4 text-lg font-bold text-slate-900">{allJobs.length || assignments.length || monthlyVisits.length ? `No ${filter === "Requests" ? "new requests" : filter.toLowerCase()} jobs` : "No assigned jobs yet"}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">{allJobs.length || assignments.length || monthlyVisits.length ? "Try another filter to see more of your work." : "New requests and accepted bookings will appear here when they’re available."}</p>
    </section>}
  </main>;
}
