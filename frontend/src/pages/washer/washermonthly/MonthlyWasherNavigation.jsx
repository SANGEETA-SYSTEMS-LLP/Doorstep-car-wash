import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useOutletContext, useParams } from "react-router-dom";
import WasherNavigationContent from "../washernavigation/WasherNavigationContent";
import { arriveAtMonthlyWash, sendWasherLocation } from "../../../services/washer/washerJobService";
import { WASHER_LOCATION_REFRESH_MS } from "../../../services/washer/washerLocationConfig";

function asActiveJob(visit) {
  return {
    id: visit.booking?.booking_number || `Wash ${visit.wash_number}`,
    databaseId: visit.id,
    service: `${visit.booking?.package?.name || "Monthly wash"} · Wash ${visit.wash_number}`,
    customer: visit.booking?.customer,
    location: visit.booking?.location,
  };
}

const statusOrder = ["assigned", "accepted", "washer_on_the_way", "arrived", "service_started", "washing_complete", "completed"];

export default function MonthlyWasherNavigation() {
  const { visitId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const workspace = useOutletContext();
  const storedVisit = workspace.data?.monthlyVisits?.find(item => item.id === visitId);
  const routeStatus = location.state?.visitStatus;
  const visit = storedVisit && routeStatus && statusOrder.indexOf(routeStatus) > statusOrder.indexOf(storedVisit.status)
    ? { ...storedVisit, status: routeStatus } : storedVisit;
  const [currentLocation, setCurrentLocation] = useState(null);
  const [locationError, setLocationError] = useState("");
  const [arriving, setArriving] = useState(false);

  useEffect(() => {
    if (!visit || visit.status !== "washer_on_the_way") return undefined;
    if (!navigator.geolocation) {
      setLocationError("Location services are not supported by this browser. Use Navigate to open directions.");
      return undefined;
    }
    let active = true;
    let lastSent = 0;
    const send = async position => {
      if (!active) return;
      const { latitude, longitude, heading, accuracy, speed } = position.coords;
      setCurrentLocation({ latitude, longitude, heading, accuracy, speed, updatedAt: position.timestamp });
      if (Date.now() - lastSent < WASHER_LOCATION_REFRESH_MS) return;
      lastSent = Date.now();
      try { await sendWasherLocation({ latitude, longitude, heading, accuracy, speed }); if (active) setLocationError(""); }
      catch (error) { if (active) setLocationError(error.message || "Unable to send your location. Check your connection."); }
    };
    const watch = navigator.geolocation.watchPosition(send, () => {
      if (active) setLocationError("Allow location access to continue navigation.");
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 });
    return () => { active = false; navigator.geolocation.clearWatch(watch); };
  }, [visit?.id, visit?.status]);

  async function markArrived() {
    if (arriving) return;
    setArriving(true);
    setLocationError("");
    try {
      const result = await arriveAtMonthlyWash(visit.id);
      workspace.refresh();
      navigate(`/washer/monthly-visits/${visit.id}/service`, { state: { visitStatus: result?.visit?.status || "arrived" } });
    } catch (error) { setLocationError(error.message || "Unable to mark arrival."); }
    finally { setArriving(false); }
  }

  if (workspace.loading && !visit) return <main className="p-8"><p role="status">Loading scheduled wash…</p></main>;
  if (!visit) return <main className="mx-auto max-w-xl p-8"><p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">This monthly wash is not assigned to your account.</p><Link className="mt-4 inline-block text-green-800 underline" to="/washer/jobs">Back to my jobs</Link></main>;

  return <main className="mx-auto max-w-7xl p-5 lg:p-8">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><Link to="/washer/jobs" className="text-sm font-semibold text-green-800 underline">Back to my jobs</Link><p className="mt-2 text-sm font-semibold text-slate-700">Monthly plan · Wash {visit.wash_number} · {visit.scheduled_date} · {String(visit.scheduled_start_time || "").slice(0, 5)}</p></div></div>
    {locationError && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{locationError}</p>}
    <WasherNavigationContent currentLocation={currentLocation} activeJob={asActiveJob(visit)} savedWasherLocation={null} savedLocationLoaded currentDate={visit.scheduled_date} navigate={navigate} jobId={visit.booking?.booking_number || `Wash ${visit.wash_number}`} handleArrived={markArrived} />
    <p className="mt-3 text-right text-xs text-slate-500">Washer ID: {workspace.data?.washer?.referenceId}</p>
  </main>;
}
