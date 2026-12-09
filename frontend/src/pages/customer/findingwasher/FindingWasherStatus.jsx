import { useState } from "react";
import { CalendarDays, Car, Clock3, MapPin, Search, ShieldCheck } from "lucide-react";
import WasherFound from "./WasherFound";
import BookingDetail from "./BookingDetail";
import ServicePhotos from "../servicecompleted/ServicePhotos";
import { createReview, skipReview } from "../../../services/reviews/reviewService";

function FindingWasherStatus({ booking, databaseBooking, navigate, washerFound, monthlyVisit }) {
  const [ratings, setRatings] = useState({});
  const [comments, setComments] = useState({});
  const [busyVisit, setBusyVisit] = useState("");
  const [reviewError, setReviewError] = useState("");
  const completedVisits = (databaseBooking?.monthly_schedule || []).filter(visit => visit.status === "completed");
  async function reviewVisit(visit, skip = false) {
    if (!skip && !ratings[visit.id]) { setReviewError("Please select a star rating for this wash."); return; }
    setBusyVisit(visit.id); setReviewError("");
    try {
      if (skip) await skipReview(databaseBooking.id, visit.id);
      else await createReview(databaseBooking.id, { rating: ratings[visit.id], comment: comments[visit.id] || "", monthlyScheduleId: visit.id });
      navigate(0);
    } catch (error) { setReviewError(error.message || "Unable to save your review."); }
    finally { setBusyVisit(""); }
  }
  const monthlyStatus = monthlyVisit?.status;
  const monthlyHeading = {
    pending_payment: "Waiting for payment",
    pending_assignment: `Wash ${monthlyVisit?.wash_number || ""} · waiting for supervisor review`,
    assigned: "Washer assigned · waiting for acceptance",
    accepted: "Washer accepted the service",
    washer_on_the_way: "Washer is on the way",
    arrived: "Washer has arrived",
    service_started: "Your wash is in progress",
    washing_complete: "Wash finished · final photos pending",
    completed: "Wash completed",
    cancelled: "Visit cancelled",
  }[monthlyStatus] || "Monthly wash schedule confirmed";
  const monthlyMessage = ["pending_payment", "pending_assignment"].includes(monthlyStatus)
    ? "Your supervisor will review the confirmed schedule and assign a washer for this visit."
    : monthlyStatus === "assigned"
      ? "Your supervisor assigned this visit. The washer needs to accept it before starting the trip."
      : monthlyVisit?.washer
        ? `${monthlyVisit.washer.name} is assigned to this monthly wash.`
        : "Your monthly wash visit is being updated.";
  return (
    <aside className="space-y-5">
            <div className="rounded-3xl border border-slate-200 bg-white p-6">
              {monthlyVisit ? (
                <>
                  <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-green-50 text-green-600">
                    {monthlyStatus === "completed" ? <ShieldCheck size={34} /> : <CalendarDays size={34} className={monthlyStatus === "pending_assignment" ? "animate-pulse" : ""} />}
                  </div>
                  <div className="mt-5 text-center">
                    <h2 className="text-2xl font-bold">{monthlyHeading}</h2>
                    <p className="mt-2 text-slate-500">Wash {monthlyVisit.wash_number} · {monthlyVisit.scheduled_date} · {String(monthlyVisit.scheduled_start_time || "").slice(0, 5)}</p>
                    <p className="mt-2 text-slate-500">{monthlyMessage}</p>
                    {monthlyVisit.washer?.phone && <a className="mt-3 inline-block font-semibold text-green-800 underline" href={`tel:${String(monthlyVisit.washer.phone).replace(/[^+0-9]/g, "")}`}>Contact {monthlyVisit.washer.name}</a>}
                  </div>
                  {!!databaseBooking?.monthly_schedule?.length && <ol className="mt-5 space-y-2 text-left">{databaseBooking.monthly_schedule.map(visit => <li key={visit.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm"><span><strong>Wash {visit.wash_number}:</strong> {visit.scheduled_date} · {String(visit.scheduled_start_time || "").slice(0, 5)}</span><span className="text-xs font-semibold capitalize text-slate-600">{visit.status.replaceAll("_", " ")}</span></li>)}</ol>}
                  {completedVisits.length > 0 && <section className="mt-6 space-y-4 border-t border-slate-100 pt-5 text-left"><h3 className="font-bold text-slate-900">Completed washes · photos and reviews</h3>{completedVisits.map(visit => {
                    const beforePhotos = (visit.photos || []).filter(photo => photo.photo_type === "before");
                    const afterPhotos = (visit.photos || []).filter(photo => photo.photo_type === "after");
                    return <article key={visit.id} className="rounded-xl border border-slate-200 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><strong>Wash {visit.wash_number} · {visit.scheduled_date}</strong>{visit.review ? <span className="text-sm font-semibold text-green-800">{visit.review.skipped_at ? "Review skipped" : `Reviewed · ${"★".repeat(visit.review.rating)}${"☆".repeat(5 - visit.review.rating)}`}</span> : <span className="text-xs font-semibold text-emerald-700">Completed</span>}</div>
                      <ServicePhotos beforePhotos={beforePhotos} afterPhotos={afterPhotos} loading={false} error="" onRefresh={() => navigate(0)} onError={() => {}} />
                      {!visit.review && <div className="mt-3"><p className="text-sm font-semibold">Rate this wash</p><div className="mt-1 flex gap-1" role="radiogroup" aria-label={`Rating for wash ${visit.wash_number}`}>{[1,2,3,4,5].map(star => <button key={star} type="button" aria-label={`${star} stars`} aria-pressed={ratings[visit.id] === star} onClick={() => setRatings(value => ({ ...value, [visit.id]: star }))} className={`text-2xl ${star <= (ratings[visit.id] || 0) ? "text-amber-500" : "text-slate-300"}`}>★</button>)}</div><textarea value={comments[visit.id] || ""} onChange={event => setComments(value => ({ ...value, [visit.id]: event.target.value }))} maxLength={5000} placeholder="Share your experience (optional)" className="mt-2 w-full rounded-lg border border-slate-300 p-3 text-sm"/><div className="mt-2 flex gap-2"><button type="button" disabled={busyVisit === visit.id || !ratings[visit.id]} onClick={() => reviewVisit(visit)} className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busyVisit === visit.id ? "Saving…" : "Submit review"}</button><button type="button" disabled={busyVisit === visit.id} onClick={() => reviewVisit(visit, true)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">Skip review</button></div></div>}
                    </article>;
                  })}{reviewError && <p role="alert" className="text-sm text-red-700">{reviewError}</p>}</section>}
                </>
              ) : !washerFound ? (
                <>
                  <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-green-50 text-green-600">
                    <Search
                      size={34}
                      className="animate-pulse"
                    />
                  </div>

                  <div className="mt-5 text-center">
                    <h2 className="text-2xl font-bold">
                      {databaseBooking?.status === "payment_completed" ? "Payment completed · waiting for supervisor review" : databaseBooking?.status === "pending" ? "Waiting for supervisor review" : databaseBooking?.status === "confirmed" ? "Booking accepted" : databaseBooking?.status === "finding_washer"
                        ? "Finding your washer..."
                        : databaseBooking
                          ? "Booking status: " + (databaseBooking.status || "pending").split("_").join(" ")
                          : "Loading booking..."}
                    </h2>
                    {databaseBooking && !washerFound && (
                      <p className="mt-2 text-slate-500">
                        Your supervisor will check your booking details and assign an available washer. Assigned washer details will appear here.
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <WasherFound
                  onTrack={() =>
                    navigate("/customer/track-booking")
                  }
                />
              )}
            </div>

            {databaseBooking && (
              <p className="mt-3 text-sm font-semibold text-green-600">
                {databaseBooking.booking_number}
              </p>
            )}

            {/* BOOKING */}

            <div className="rounded-3xl border border-slate-200 bg-white p-6">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Booking Details
              </p>

              <div className="mt-5 space-y-5">
                <BookingDetail
                  icon={<Car />}
                  title={booking.package?.name || "Car Wash"}
                  text={
                    booking.vehicle
                      ? `${booking.vehicle.name} • ${booking.vehicle.type}`
                      : "Vehicle"
                  }
                />

                <BookingDetail
                  icon={<Clock3 />}
                  title={booking.schedule?.time || "Time not selected"}
                  text={
                    booking.schedule?.date
                      ? `${booking.schedule.date.date} ${booking.schedule.date.month} 2026`
                      : "Date not selected"
                  }
                />

                <BookingDetail
                  icon={<MapPin />}
                  title={booking.location?.name || "Service Location"}
                  text={`${booking.address?.tower || ""}${
                    booking.address?.flatNumber
                      ? ` • Flat ${booking.address.flatNumber}`
                      : ""
                  }`}
                />
              </div>
            </div>

            <div className="flex gap-3 rounded-2xl bg-green-50 p-5">
              <ShieldCheck
                size={21}
                className="shrink-0 text-green-600"
              />

              <div>
                <p className="text-sm font-bold text-green-800">
                  Verified professionals
                </p>

                <p className="mt-1 text-xs leading-5 text-green-700">
                  Washers are verified before they can accept
                  customer jobs.
                </p>
              </div>
            </div>
          </aside>
  );
}

export default FindingWasherStatus;
