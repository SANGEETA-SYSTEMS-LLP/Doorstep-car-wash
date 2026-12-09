import { useState } from "react";
import { CalendarDays, Car, Check, CheckCircle2, Clock3, MapPin, Route, UploadCloud } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import {
  acceptMonthlyWash, completeMonthlyWash, declineMonthlyWash,
  markMonthlyWashingComplete, startMonthlyWashJourney,
  startMonthlyWashService, uploadMonthlyWashPhotos,
} from "../../services/washer/washerJobService";
import { ContactButtons } from "./WasherBookingCard";

const progressStages = ["Assigned", "On the way", "Arrived", "Washing", "Done"];

function monthlyProgressIndex(status) {
  if (status === "completed") return 4;
  if (["service_started", "washing_complete"].includes(status)) return 3;
  if (status === "arrived") return 2;
  if (status === "washer_on_the_way") return 1;
  return 0;
}

export default function MonthlyWashWorkflowCard({ visit, onUpdated, serviceView = false, detailsView = false }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [beforeFiles, setBeforeFiles] = useState([]);
  const [afterFiles, setAfterFiles] = useState([]);
  const [photoBusy, setPhotoBusy] = useState("");
  const photos = visit.photos || [];
  const beforePhotos = photos.filter(photo => photo.type === "before");
  const afterPhotos = photos.filter(photo => photo.type === "after");
  const vehicleName = [visit.booking?.vehicle?.brand, visit.booking?.vehicle?.model].filter(Boolean).join(" ") || "Vehicle";
  const mapsDestination = visit.booking?.location?.latitude != null && visit.booking?.location?.longitude != null
    ? `${visit.booking.location.latitude},${visit.booking.location.longitude}`
    : visit.booking?.location?.address || visit.booking?.service_address;
  const mapsUrl = mapsDestination ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapsDestination)}` : null;
  const navigationPath = `/washer/monthly-visits/${visit.id}/navigation`;
  const servicePath = `/washer/monthly-visits/${visit.id}/service`;
  const detailsPath = `/washer/monthly-visits/${visit.id}`;

  async function advance(action) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await action(visit.id); await onUpdated?.(); }
    catch (err) { setError(err.message || "Unable to update this monthly wash."); }
    finally { setBusy(false); }
  }

  async function acceptAndOpenDetails() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await acceptMonthlyWash(visit.id);
      await onUpdated?.();
      navigate(detailsPath, { state: { visitStatus: "accepted" } });
    } catch (err) { setError(err.message || "Unable to accept this monthly wash."); }
    finally { setBusy(false); }
  }

  async function upload(type) {
    const files = type === "before" ? beforeFiles : afterFiles;
    if (!files.length || photoBusy) return;
    setPhotoBusy(type);
    setError("");
    try {
      await uploadMonthlyWashPhotos({ scheduleId: visit.id, type, files });
      if (type === "before") setBeforeFiles([]); else setAfterFiles([]);
      await onUpdated?.();
    } catch (err) { setError(err.message || `Unable to upload ${type} photos.`); }
    finally { setPhotoBusy(""); }
  }

  async function startJourney() {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await startMonthlyWashJourney(visit.id); await onUpdated?.(); navigate(navigationPath, { state: { visitStatus: "washer_on_the_way" } }); }
    catch (err) { setError(err.message || "Unable to start navigation."); }
    finally { setBusy(false); }
  }

  const buttonClass = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-green-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-900 disabled:cursor-not-allowed disabled:opacity-50";
  const filePicker = (type, files, setFiles) => <div className="mt-3 flex flex-wrap items-center gap-3">
    <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
      <UploadCloud size={16} />Choose {type} photos
      <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple onChange={event => { setFiles(Array.from(event.target.files || []).slice(0, 5)); event.currentTarget.value = ""; }} />
    </label>
    <span className="text-xs text-slate-500">{files.length ? `${files.length} selected` : "Up to 5 JPG, PNG, or WEBP photos"}</span>
  </div>;

  return <article className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
    <header className={`flex flex-wrap items-center justify-between gap-3 rounded-xl p-4 ${visit.status === "assigned" ? "bg-green-900 text-white" : "border-b border-slate-100 bg-white"}`}>
      <div><p className={`text-[11px] font-bold uppercase tracking-[0.16em] ${visit.status === "assigned" ? "text-green-200" : "text-slate-500"}`}>{visit.status === "assigned" ? "New wash request" : "Monthly plan visit · Wash " + visit.wash_number}</p><h2 className="mt-1 text-lg font-bold">{visit.booking?.booking_number || "Scheduled wash"}</h2></div>
      {visit.status === "assigned" ? <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold">Needs your response</span> : <span className="rounded-full bg-green-50 px-3 py-1.5 text-xs font-bold capitalize text-green-800">{visit.status.replaceAll("_", " ")}</span>}
    </header>
    <ol aria-label="Job progress" className="mt-4 grid grid-cols-5 gap-1">
      {progressStages.map((stage, index) => {
        const reached = index <= monthlyProgressIndex(visit.status);
        return <li key={stage} className="min-w-0 text-center"><span className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full ${reached ? "bg-green-700 text-white" : "bg-slate-100 text-slate-400"}`}>{reached ? <Check size={14} /> : <span className="text-xs">{index + 1}</span>}</span><span className={`mt-1 block truncate text-[10px] sm:text-xs ${reached ? "font-semibold text-green-800" : "text-slate-400"}`}>{stage}</span></li>;
      })}
    </ol>
    <div className="mt-3 grid gap-1 text-sm text-slate-600">
      <p className="flex items-center gap-2 font-semibold text-slate-800"><Clock3 size={15} className="text-emerald-700" />{visit.scheduled_date} · {String(visit.scheduled_start_time || "").slice(0, 5)}</p>
      <p className="flex items-center gap-2"><Car size={15} className="text-emerald-700" />{vehicleName} · {visit.booking?.vehicle?.vehicle_number || "Number unavailable"}</p>
      <p className="flex items-start gap-2 leading-5"><MapPin size={15} className="mt-0.5 shrink-0 text-emerald-700" />{visit.booking?.location?.address || visit.booking?.service_address || "Service address unavailable"}</p>
      {mapsUrl && <a href={mapsUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex w-fit items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 font-semibold text-green-800"><Route size={15} />Navigate</a>}
    </div>

    <div className="mt-4 border-t border-slate-100 pt-4">
      {visit.booking?.customer?.phone && <div className="mb-4"><ContactButtons phone={visit.booking.customer.phone} /></div>}
      {visit.status === "assigned" && <><p className="text-sm text-slate-600">Your supervisor assigned this service request. Accept it to begin.</p><div className="mt-3 grid grid-cols-2 gap-3"><button type="button" className="rounded-xl border border-red-200 p-3 font-semibold text-red-700 disabled:opacity-50" disabled={busy} onClick={() => advance(declineMonthlyWash)}>{busy ? "Updating…" : "Decline"}</button><button type="button" className="rounded-xl bg-green-700 p-3 font-semibold text-white disabled:opacity-50" disabled={busy} onClick={acceptAndOpenDetails}>{busy ? "Confirming…" : "Accept request"}</button></div></>}
      {visit.status === "accepted" && <><p className="text-sm text-slate-600">Service accepted. Open the job details to start the step-by-step service workflow.</p>{detailsView ? <button type="button" className={`${buttonClass} mt-3`} disabled={busy} onClick={startJourney}>{busy ? "Starting…" : "Start navigation"}</button> : <Link to={detailsPath} className={`${buttonClass} mt-3`}>Open wash details</Link>}</>}
      {visit.status === "washer_on_the_way" && <><p className="text-sm text-slate-600">Travel to the customer location, then mark your arrival in navigation.</p><Link to={navigationPath} className={`${buttonClass} mt-3`}>Continue to customer</Link></>}
      {visit.status === "arrived" && !serviceView && <><p className="text-sm text-slate-600">You’ve arrived. Continue to the before-service photos and wash checklist.</p><Link to={servicePath} className={`${buttonClass} mt-3`}>Open wash workflow</Link></>}
      {visit.status === "arrived" && serviceView && <>
        <p className="text-sm font-semibold text-slate-800">Step 3: Upload clear photos before washing.</p>
        {beforePhotos.length > 0 && <p className="mt-1 text-xs font-semibold text-emerald-700">{beforePhotos.length} before-service photo(s) saved.</p>}
        {filePicker("before-service", beforeFiles, setBeforeFiles)}
        {beforeFiles.length > 0 && <button type="button" className={`${buttonClass} mt-3`} disabled={photoBusy === "before"} onClick={() => upload("before")}>{photoBusy === "before" ? "Uploading…" : "Upload before photos"}</button>}
        {beforePhotos.length > 0 && <button type="button" className={`${buttonClass} ml-2 mt-3`} disabled={busy || Boolean(photoBusy)} onClick={() => advance(startMonthlyWashService)}>{busy ? "Starting…" : "Start washing"}</button>}
      </>}
      {visit.status === "service_started" && !serviceView && <><p className="text-sm text-slate-600">The wash is in progress.</p><Link to={servicePath} className={`${buttonClass} mt-3`}>Continue wash checklist</Link></>}
      {visit.status === "service_started" && serviceView && <><p className="text-sm text-slate-600">Complete the wash. Then continue to after-service photos.</p><button type="button" className={`${buttonClass} mt-3`} disabled={busy} onClick={() => advance(markMonthlyWashingComplete)}>{busy ? "Saving…" : "Washing finished"}</button></>}
      {visit.status === "washing_complete" && !serviceView && <><p className="text-sm text-slate-600">Washing is finished. Upload after-service photos to complete the visit.</p><Link to={servicePath} className={`${buttonClass} mt-3`}>Continue wash checklist</Link></>}
      {visit.status === "washing_complete" && serviceView && <>
        <p className="text-sm font-semibold text-slate-800">Upload clear photos of the washed vehicle.</p>
        {afterPhotos.length > 0 && <p className="mt-1 text-xs font-semibold text-emerald-700">{afterPhotos.length} after-service photo(s) saved.</p>}
        {filePicker("after-service", afterFiles, setAfterFiles)}
        {afterFiles.length > 0 && <button type="button" className={`${buttonClass} mt-3`} disabled={photoBusy === "after"} onClick={() => upload("after")}>{photoBusy === "after" ? "Uploading…" : "Upload after photos"}</button>}
        {afterPhotos.length > 0 && <button type="button" className={`${buttonClass} ml-2 mt-3`} disabled={busy || Boolean(photoBusy)} onClick={() => advance(completeMonthlyWash)}>{busy ? "Completing…" : "Mark service complete"}</button>}
      </>}
      {visit.status === "completed" && <p className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700"><CheckCircle2 size={17} />{photos.length ? "Service completed. Photos are saved." : "This visit was marked completed earlier."}</p>}
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {photos.length > 0 && <div className="mt-3 flex gap-2">{photos.slice(-4).map(photo => <img key={photo.id} src={photo.url} alt={`${photo.type} service evidence`} className="h-14 w-14 rounded-lg border border-slate-200 object-cover" />)}</div>}
    </div>
  </article>;
}
