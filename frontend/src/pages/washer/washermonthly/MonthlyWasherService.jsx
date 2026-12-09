import { Link, useLocation, useOutletContext, useParams } from "react-router-dom";
import MonthlyWashWorkflowCard from "../../../components/washer/MonthlyWashWorkflowCard";

const statusOrder = ["assigned", "accepted", "washer_on_the_way", "arrived", "service_started", "washing_complete", "completed"];

export default function MonthlyWasherService() {
  const { visitId } = useParams();
  const location = useLocation();
  const { data, loading, error, refresh } = useOutletContext();
  const storedVisit = data?.monthlyVisits?.find(item => item.id === visitId);
  const routeStatus = location.state?.visitStatus;
  const visit = storedVisit && routeStatus && statusOrder.indexOf(routeStatus) > statusOrder.indexOf(storedVisit.status)
    ? { ...storedVisit, status: routeStatus } : storedVisit;

  if (loading && !visit) return <main className="p-8"><p role="status">Loading monthly wash checklist…</p></main>;
  if (!visit) return <main className="mx-auto max-w-xl p-8"><p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">This monthly wash is not assigned to your account.</p><Link className="mt-4 inline-block text-green-800 underline" to="/washer/jobs">Back to my jobs</Link></main>;

  return <main className="mx-auto max-w-4xl space-y-5 p-5 lg:p-8">
    <Link to="/washer/jobs" className="text-sm font-semibold text-green-800 underline">Back to my jobs</Link>
    <header><p className="text-xs font-bold uppercase tracking-[0.16em] text-green-700">Monthly plan · Wash {visit.wash_number}</p><h1 className="mt-1 text-3xl font-bold text-slate-950">Service workflow</h1><p className="mt-2 text-sm text-slate-500">Follow each step in order and keep the before and after photos for this visit.</p></header>
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
    <MonthlyWashWorkflowCard visit={visit} onUpdated={refresh} serviceView />
  </main>;
}
