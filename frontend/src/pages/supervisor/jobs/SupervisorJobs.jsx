import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  assignWasherToMonthlySchedule,
  getSupervisorJobs,
  getSupervisorMonthlySchedules,
  getSupervisorWasherRoster,
} from "../../../services/supervisor/supervisorService";
import SupervisorJobCard from "./SupervisorJobCard";

const filters = [
  { value: "requests", label: "New requests" },
  { value: "unassigned", label: "Awaiting washer" },
  { value: "all", label: "All active" },
];

const isRequest = job => job.status === "payment_completed" && !job.assigned_washer_id;
const displayStatus = status => String(status || "pending_assignment").replaceAll("_", " ");
const statusClasses = status => status === "completed" ? "bg-emerald-50 text-emerald-800"
  : status === "pending_assignment" ? "bg-amber-50 text-amber-800"
    : status === "cancelled" ? "bg-slate-100 text-slate-500"
      : "bg-blue-50 text-blue-800";
const scheduledSlot = (date, time, duration = 60) => {
  const start = Date.parse(`${date}T${String(time || "").slice(0, 8)}+05:30`);
  return Number.isFinite(start) ? { start, end: start + (Number(duration) || 60) * 60_000 } : null;
};
const slotsOverlap = (left, right) => left && right && left.start < right.end && right.start < left.end;
const isMonthlyVisitPast = visit => {
  const slot = scheduledSlot(visit.scheduled_date, visit.scheduled_start_time, 1);
  return !slot || slot.start <= Date.now();
};

export default function SupervisorJobs() {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [monthlySchedules, setMonthlySchedules] = useState([]);
  const [monthlyWashers, setMonthlyWashers] = useState([]);
  const [selectedMonthlyWashers, setSelectedMonthlyWashers] = useState({});
  const [monthlyError, setMonthlyError] = useState("");
  const [assigningMonthly, setAssigningMonthly] = useState("");
  const [filter, setFilter] = useState("requests");

  useEffect(() => {
    let active = true;
    let pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      try {
        const [jobData, monthlyData, roster] = await Promise.all([
          getSupervisorJobs(),
          getSupervisorMonthlySchedules(),
          getSupervisorWasherRoster(),
        ]);
        if (active) {
          setJobs(jobData.jobs || []);
          setMonthlySchedules(monthlyData.schedules || []);
          setMonthlyWashers(roster.washers || []);
          setError("");
          setMonthlyError("");
        }
      } catch (err) {
        if (active) setError(err.message || "Unable to load bookings.");
      } finally {
        pending = false;
        if (active) setLoading(false);
      }
    };
    load();
    const timer = setInterval(load, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [version]);

  async function assignMonthlyWash(scheduleId, washerId) {
    setAssigningMonthly(scheduleId);
    setMonthlyError("");
    try {
      const result = await assignWasherToMonthlySchedule(scheduleId, washerId);
      setSelectedMonthlyWashers(current => ({ ...current, [scheduleId]: "" }));
      setVersion(value => value + 1);
      if (result.customerNotified === false) {
        setMonthlyError("Washer assigned, but the customer notification could not be sent. Check the backend notification-table grants.");
      }
    } catch (err) {
      setMonthlyError(err.message || "Unable to assign this monthly wash.");
    } finally {
      setAssigningMonthly("");
    }
  }

  const visibleJobs = jobs
    .filter(job => filter === "all" || (filter === "requests"
      ? isRequest(job)
      : !job.assigned_washer_id && !isRequest(job)))
    .sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));

  const monthlyGroups = useMemo(() => {
    const groups = new Map();
    for (const visit of monthlySchedules) {
      if (!groups.has(visit.booking_id)) groups.set(visit.booking_id, []);
      groups.get(visit.booking_id).push(visit);
    }
    return [...groups.entries()]
      .map(([bookingId, visits]) => ({
        bookingId,
        booking: visits[0]?.booking || null,
        visits: [...visits].sort((a, b) => a.wash_number - b.wash_number),
      }))
      .sort((a, b) => String(a.booking?.booking_number || a.bookingId)
        .localeCompare(String(b.booking?.booking_number || b.bookingId)));
  }, [monthlySchedules]);

  const visibleMonthlyGroups = monthlyGroups.map(group => ({
    ...group,
    allVisits: group.visits,
    visits: group.visits.filter(visit => filter === "all"
      || (filter === "requests" ? visit.status === "pending_assignment" : visit.status === "assigned")),
  })).filter(group => group.visits.length > 0);

  const filterCounts = {
    requests: jobs.filter(isRequest).length + monthlySchedules.filter(visit => visit.status === "pending_assignment").length,
    unassigned: jobs.filter(job => !job.assigned_washer_id && !isRequest(job)).length + monthlySchedules.filter(visit => visit.status === "assigned").length,
    all: jobs.length + monthlySchedules.length,
  };

  const monthlyAssignedCount = monthlySchedules.filter(visit => visit.assigned_washer_id).length;
  const monthlyCompletedCount = monthlySchedules.filter(visit => visit.status === "completed").length;

  function washerIsFreeForVisit(washerId, targetVisit) {
    const targetSlot = scheduledSlot(targetVisit.scheduled_date, targetVisit.scheduled_start_time, targetVisit.booking?.package?.duration_minutes);
    if (!targetSlot) return false;
    const oneTimeConflict = jobs.some(job => job.assigned_washer_id === washerId
      && !["completed", "closed", "cancelled", "customer_confirmed", "payment_completed"].includes(job.status)
      && slotsOverlap(targetSlot, scheduledSlot(job.scheduled_date, job.scheduled_start_time, job.package?.duration_minutes)));
    if (oneTimeConflict) return false;
    return !monthlySchedules.some(visit => visit.id !== targetVisit.id && visit.assigned_washer_id === washerId
      && !["completed", "cancelled"].includes(visit.status)
      && slotsOverlap(targetSlot, scheduledSlot(visit.scheduled_date, visit.scheduled_start_time, visit.booking?.package?.duration_minutes)));
  }

  return <section className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-green-700">Booking inbox</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Active jobs</h1>
        <p className="mt-3 leading-7 text-slate-600">Review paid bookings and assign linked, verified washers. Monthly bookings and one-time jobs are shown in separate sections.</p>
      </div>
      <button type="button" onClick={() => setVersion(value => value + 1)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-green-200 hover:bg-green-50 hover:text-green-800">
        <RefreshCw size={16} />Refresh
      </button>
    </header>

    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-green-100 bg-green-50/70 px-4 py-3 text-sm text-green-950">
      <span className="h-2 w-2 rounded-full bg-emerald-500" />Updates every 15 seconds
      <span className="hidden text-green-300 sm:inline">·</span>
      <span className="text-green-800/80">The washer accepts an assignment before their details appear to the customer.</span>
    </div>

    <nav aria-label="Filter all supervisor jobs" className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
      {filters.map(({ value, label }) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${filter === value ? "border-green-900 bg-green-900 text-white shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"}`}>
        {label}<span className={`rounded-md px-1.5 py-0.5 text-xs ${filter === value ? "bg-white/15 text-white" : "bg-slate-100 text-slate-500"}`}>{filterCounts[value]}</span>
      </button>)}
    </nav>

    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}

    <section className="space-y-4 rounded-2xl border border-emerald-100 bg-emerald-50/40 p-5 shadow-sm">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-green-800">Monthly bookings</p>
          <h2 className="mt-1 text-xl font-bold text-slate-950">Wash schedules</h2>
          <p className="mt-1 text-sm text-slate-600">Each monthly booking has its own section, with visits listed in wash order.</p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-semibold">
          <span className="rounded-full bg-white px-3 py-2 text-slate-600">{visibleMonthlyGroups.length} bookings</span>
          <span className="rounded-full bg-white px-3 py-2 text-slate-600">{monthlyAssignedCount}/{monthlySchedules.length} assigned</span>
          <span className="rounded-full bg-white px-3 py-2 text-emerald-800">{monthlyCompletedCount} completed</span>
        </div>
      </header>

      {monthlyError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{monthlyError}</p>}

      {visibleMonthlyGroups.length ? <div className="space-y-4">
        {visibleMonthlyGroups.map(group => {
          const booking = group.booking || {};
          const completedCount = group.allVisits.filter(visit => visit.status === "completed").length;
          const assignedCount = group.allVisits.filter(visit => Boolean(visit.assigned_washer_id)).length;
          const vehicleName = [booking.vehicle?.brand, booking.vehicle?.model].filter(Boolean).join(" ") || "Vehicle";
          const packageName = /monthly/i.test(booking.package?.name || "")
            ? booking.package.name
            : `${group.visits.length}-wash monthly plan`;
          return <article key={group.bookingId} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wide text-green-800">{packageName}</p>
                <h3 className="mt-1 text-lg font-bold text-slate-950">{booking.booking_number || "Monthly booking"}</h3>
                <p className="mt-1 text-sm text-slate-600">{booking.customer?.full_name || "Customer"} · {vehicleName}</p>
                <p className="mt-1 truncate text-xs text-slate-500">{booking.customer?.phone || "Phone unavailable"} · {booking.service_address || "Service address unavailable"}</p>
              </div>
              <span className="shrink-0 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">{completedCount}/{group.visits.length} washes complete · {assignedCount} assigned</span>
            </header>

            <ol aria-label={`Scheduled visits for ${booking.booking_number || "monthly booking"}`} className="divide-y divide-slate-100 px-4 sm:px-5">
              {group.visits.map(visit => {
                const eligibleWashers = monthlyWashers.filter(washer => washer.active && washer.verified);
                const availableWashers = eligibleWashers.filter(washer => washerIsFreeForVisit(washer.id, visit));
                const tooLateToAssign = visit.status === "pending_assignment" && isMonthlyVisitPast(visit);
                return <li key={visit.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex h-10 min-w-10 items-center justify-center rounded-xl bg-green-50 px-2 text-xs font-bold uppercase text-green-800">Wash {visit.wash_number}</span>
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{visit.scheduled_date} <span className="text-slate-400">·</span> {String(visit.scheduled_start_time).slice(0, 5)}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusClasses(visit.status)}`}>{tooLateToAssign ? "time passed · assignment closed" : displayStatus(visit.status)}</span>
                      {visit.washer && <span className="text-xs text-slate-600">{visit.washer.name}{visit.washer.phone ? ` · ${visit.washer.phone}` : ""}</span>}
                    </div>
                  </div>
                </div>
                {visit.status === "pending_assignment" && !tooLateToAssign && <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                  <select
                    aria-label={`Choose washer for ${booking.booking_number || "monthly booking"}, wash ${visit.wash_number}`}
                    value={selectedMonthlyWashers[visit.id] || ""}
                    disabled={Boolean(assigningMonthly)}
                    onChange={event => setSelectedMonthlyWashers(current => ({ ...current, [visit.id]: event.target.value }))}
                    className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="">Choose verified washer…</option>
                    {availableWashers.map(washer => <option key={washer.id} value={washer.id}>{washer.name || washer.id}</option>)}
                  </select>
                  <button type="button" disabled={!availableWashers.some(washer => washer.id === selectedMonthlyWashers[visit.id]) || Boolean(assigningMonthly)} onClick={() => assignMonthlyWash(visit.id, selectedMonthlyWashers[visit.id])} className="min-h-10 rounded-lg bg-green-900 px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
                    {assigningMonthly === visit.id ? "Sending…" : "Assign washer"}
                  </button>
                </div>}
                {tooLateToAssign && <p className="w-full text-sm text-amber-800 sm:w-auto">Scheduled time has passed. Assign a washer to an upcoming wash.</p>}
                {visit.status === "pending_assignment" && !tooLateToAssign && eligibleWashers.length > 0 && availableWashers.length === 0 && <p className="w-full text-sm text-amber-800">No verified washer is free for this time slot.</p>}
              </li>})}
            </ol>
          </article>;
        })}
      </div> : <p className="rounded-xl border border-dashed border-emerald-200 bg-white p-5 text-sm text-slate-600">{filter === "all" ? "No monthly bookings or scheduled visits yet." : filter === "requests" ? "No monthly visits are awaiting supervisor assignment." : "No monthly visits are waiting for washer acceptance."}</p>}
    </section>

    <section className="space-y-4">
      <header>
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">One-time bookings</p>
        <h2 className="mt-1 text-xl font-bold text-slate-950">Individual jobs</h2>
        <p className="mt-1 text-sm text-slate-600">The filters above apply to both workflows while keeping each booking type in its own section.</p>
      </header>
      {loading ? <div role="status" className="space-y-3">{[1, 2, 3].map(item => <div key={item} className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />)}<span className="sr-only">Loading one-time booking requests…</span></div>
        : <div className="space-y-4">{visibleJobs.map(job => <SupervisorJobCard key={job.id} job={job} />)}{!error && !visibleJobs.length && <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-slate-500">{filter === "requests" ? "No new one-time requests. Incoming bookings will appear here." : "No one-time bookings in this view."}</div>}</div>}
    </section>
  </section>;
}
