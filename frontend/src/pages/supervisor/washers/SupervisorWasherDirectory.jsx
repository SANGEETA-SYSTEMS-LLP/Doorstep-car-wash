import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getSupervisorWasherRoster } from "../../../services/supervisor/supervisorService";
import SupervisorWasherRoster from "./SupervisorWasherRoster";

export default function SupervisorWasherDirectory() {
  const [washers, setWashers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const result = await getSupervisorWasherRoster();
        if (active) { setWashers(result.washers || []); setError(""); }
      } catch (err) {
        if (active) setError(err.message || "Unable to load washers.");
      } finally { pending = false; if (active) setLoading(false); }
    }
    load();
    const timer = setInterval(load, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [attempt]);
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-3xl font-bold text-slate-900">Washers by location</h1><p className="mt-2 max-w-2xl text-slate-600">This list shows washers linked to your supervisor account. A washer can be online and verified but will not appear here until linked to you; their service PIN must also match your area for customer bookings.</p></div><div className="flex flex-wrap gap-2"><Link to="/supervisor/washers/add" className="rounded-xl bg-green-800 px-4 py-3 font-semibold text-white">Link an existing washer</Link><button onClick={() => setAttempt(value => value + 1)} className="rounded-xl border bg-white px-4 py-3 font-semibold">Refresh</button></div></div>
    <SupervisorWasherRoster washers={washers} loading={loading} error={error} onRetry={() => setAttempt(value => value + 1)} />
  </div>;
}
