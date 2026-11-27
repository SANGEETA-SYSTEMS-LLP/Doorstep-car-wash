import { getWasherJob, toActiveJob } from "../../../services/washer/washerWorkspaceService";
import { useEffect, useRef, useState } from "react";
import { sendWasherLocation, markWasherArrived } from "../../../services/washer/washerJobService";
import { useNavigate, useParams } from "react-router-dom";
import { Navigation } from "lucide-react";
import { useWasher } from "../../../context/WasherContext";
import WasherNavigationContent from "./WasherNavigationContent";
import { WASHER_LOCATION_REFRESH_MS } from "../../../services/washer/washerLocationConfig";
import { apiRequest } from "../../../api/apiClient";

function WasherNavigation() {
  const { washerState, updateJobStatus, restoreJob } = useWasher();
  const { activeJob } = washerState;
  const navigate = useNavigate();
  const { jobId } = useParams();
  const [locationError, setLocationError] = useState("");
  const lastSentRef = useRef(0);
  const [loadedJobId, setLoadedJobId] = useState(null);
  const [jobError, setJobError] = useState("");
  const [savedWasherLocation, setSavedWasherLocation] = useState(null);
  const [savedLocationLoaded, setSavedLocationLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    getWasherJob(jobId).then(({ booking }) => {
      if (active) { restoreJob(toActiveJob(booking)); setLoadedJobId(jobId); setJobError(""); }
    }).catch(err => { if (active) setJobError(err.message); });
    return () => { active = false; };
  }, [jobId, restoreJob]);
  useEffect(() => {
    let active = true;
    apiRequest("/account/washer-location")
      .then(result => { if (active) setSavedWasherLocation(result.location || null); })
      .catch(error => console.warn("Saved washer location unavailable for navigation:", error.message))
      .finally(() => { if (active) setSavedLocationLoaded(true); });
    return () => { active = false; };
  }, []);
  const [currentLocation, setCurrentLocation] = useState(null);

  useEffect(() => {
    if (!activeJob?.databaseId || loadedJobId !== jobId) return;
    if (!navigator.geolocation) {
      setLocationError("Location services are not supported by this browser.");
      return;
    }

    let cancelled = false;
    lastSentRef.current = 0;
    const sendPosition = async (position) => {
      if (cancelled) return;
      const { latitude, longitude, heading, accuracy, speed } = position.coords;
      setCurrentLocation({ latitude, longitude, accuracy, updatedAt: position.timestamp });
      const now = Date.now();
      if (now - lastSentRef.current < WASHER_LOCATION_REFRESH_MS) return;
      lastSentRef.current = now;
      try {
        await sendWasherLocation({ latitude, longitude, heading, accuracy, speed });
        if (!cancelled) setLocationError("");
      } catch (error) {
        console.error("Location update:", error);
        if (!cancelled) setLocationError("Unable to send your location. Please check your connection.");
      }
    };
    const watchId = navigator.geolocation.watchPosition(
      (position) => { void sendPosition(position); },
      (error) => {
        if (cancelled) return;
        console.error(error);
        setLocationError("Please allow location access to continue navigation.");
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
    const heartbeat = window.setInterval(() => {
      if (cancelled) return;
      navigator.geolocation.getCurrentPosition(position => { void sendPosition(position); }, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    }, WASHER_LOCATION_REFRESH_MS);

    return () => {
      cancelled = true;
      window.clearInterval(heartbeat);
      navigator.geolocation.clearWatch(watchId);
    };
  }, [activeJob?.databaseId, loadedJobId, jobId]);

  const handleArrived = async () => {
    const bookingId = washerState.activeJob?.databaseId;
    if (!bookingId) return;

    try {
      // Persist the arrived status before opening the service checklist.
      await markWasherArrived(bookingId);
      updateJobStatus("washer_arrived");
      navigate(`/washer/jobs/${bookingId}/service`);
    } catch (error) {
      console.error(error);
      alert(error.message || "Unable to mark arrival.");
    }
  };

  if (loadedJobId !== jobId) {
    return <div className="p-8"><p role={jobError ? "alert" : "status"}>{jobError || "Loading assigned booking..."}</p><button onClick={() => navigate("/washer/jobs")} className="mt-4 text-green-700 underline">Back to bookings</button></div>;
  }

  if (!activeJob) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-6">
        <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center">
          <Navigation size={40} className="mx-auto text-slate-300" />
          <h2 className="mt-4 text-xl font-bold">No Active Job</h2>
          <p className="mt-2 text-sm text-slate-500">
            Accept a customer booking before starting navigation.
          </p>
          <button
            onClick={() => navigate("/washer")}
            className="mt-6 rounded-xl bg-green-600 px-6 py-3 font-semibold text-white"
          >
            Go to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {locationError && (
        <div role="alert" className="mx-5 mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">
          {locationError}
        </div>
      )}
      <WasherNavigationContent currentLocation={currentLocation} activeJob={activeJob} savedWasherLocation={savedWasherLocation} savedLocationLoaded={savedLocationLoaded} navigate={navigate} jobId={jobId} handleArrived={handleArrived} />
    </>
  );
}

export default WasherNavigation;
