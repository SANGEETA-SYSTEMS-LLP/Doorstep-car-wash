import { apiRequest } from "../../../services/core/api";
import { Link } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { useBooking } from "../../../context/BookingContext";
import { supabase } from "../../../services/auth/supabase";
import { getBookingById } from "../../../services/booking/bookingService";
import { getCustomerServicePhotos } from "../../../services/booking/customerBookingService";
import ServiceSummary from "./ServiceSummary";
import ServicePhotos from "./ServicePhotos";
import ServiceCompletedHero from "./ServiceCompletedHero";
import ValidationStatus from "./ValidationStatus";
import CompletionPayment from "./CompletionPayment";

function ServiceCompleted() {
  const { booking, updateBooking, updateStatus } = useBooking();
  const washer = booking.washer;
  const bookingAmount = Number(booking.total_amount);
  const servicePrice = Number.isFinite(bookingAmount) ? bookingAmount : Number(booking.package?.price || 0);
  const [photos, setPhotos] = useState([]);
  const [loadingPhotos, setLoadingPhotos] = useState(true);
  const [photoError, setPhotoError] = useState("");
  const [photoRefresh, setPhotoRefresh] = useState(0);
  const completed = ["customer_confirmed", "payment_completed", "closed", "completed"].includes(booking.status);
  const disputed = booking.status === "disputed";
  const serviceValidated = Boolean(booking.service_validated_at);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [showReport, setShowReport] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportError, setReportError] = useState("");
  async function confirm() {
    if (confirming) return; setConfirming(true); setConfirmError("");
    try { const result = await apiRequest(`/customer/bookings/${booking.databaseBookingId}/confirm-service`, {method:"POST"}); updateStatus(result.booking.status); }
    catch (err) { setConfirmError(err.message); } finally { setConfirming(false); }
  }
  async function reportIssue(event) {
    event.preventDefault();
    if (reporting) return;
    setReporting(true); setReportError("");
    try {
      const result = await apiRequest(`/customer/bookings/${booking.databaseBookingId}/reject-service`, {
        method: "POST",
        body: JSON.stringify({ reason: reportReason.trim() }),
      });
      updateStatus(result.booking?.status || "disputed");
    } catch (err) { setReportError(err.message || "Unable to report this service issue."); }
    finally { setReporting(false); }
  }
  const updateStatusRef = useRef(updateStatus);

  useEffect(() => {
    updateStatusRef.current = updateStatus;
  }, [updateStatus]);

  useEffect(() => {
    const bookingId = booking.databaseBookingId;
    let active = true;
    let revision = 0;
    const applyBooking = (updated) => {
      if (active && updated?.status) {
        updateStatusRef.current(updated.status);
        updateBooking({
          status: updated.status,
          service_validated_at: updated.service_validated_at || null,
          total_amount: updated.total_amount,
          extra_charge: updated.extra_charge,
          service_amount: updated.service_amount,
          platform_fee: updated.platform_fee,
          tax_amount: updated.tax_amount,
          package: updated.package || booking.package,
          vehicle: updated.vehicle || booking.vehicle,
          washer: updated.washer || booking.washer,
        });
      }
    };
    const refreshBooking = async () => {
      const version = revision;
      try {
        const updated = await getBookingById(bookingId);
        if (active && version === revision) applyBooking(updated);
      } catch (error) {
        if (active) console.error("Refresh completed booking:", error);
      }
    };

    if (!bookingId) return undefined;
    const channel = supabase
      .channel(`service-completion-${bookingId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "bookings", filter: `id=eq.${bookingId}` },
        (payload) => {
          revision += 1;
          applyBooking(payload.new);
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") refreshBooking();
      });
    refreshBooking();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [booking.databaseBookingId, booking.package, booking.vehicle, booking.washer, updateBooking]);

  useEffect(() => {
    const bookingId = booking.databaseBookingId;
    let active = true;
    setPhotos([]);
    setPhotoError("");
    if (!bookingId) {
      setLoadingPhotos(false);
      setPhotoError("Booking details are unavailable.");
      return;
    }
    setLoadingPhotos(true);
    getCustomerServicePhotos(bookingId)
      .then((data) => { if (active) setPhotos(data.photos || []); })
      .catch((error) => {
        console.error(error);
        if (active) setPhotoError(error.message || "Unable to load service photos.");
      })
      .finally(() => { if (active) setLoadingPhotos(false); });
    return () => { active = false; };
  }, [booking.databaseBookingId, photoRefresh]);

  const beforePhotos = photos.filter((photo) => photo.photo_type === "before");
  const afterPhotos = photos.filter((photo) => photo.photo_type === "after");

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto max-w-5xl p-6 py-10 lg:p-8 lg:py-14">
        <ServiceCompletedHero
          completed={completed}
          washer={washer}
          packageName={booking.package?.name}
        />

        {/* SUMMARY */}

        <ServiceSummary
          vehicle={booking.vehicle?.name}
          packageName={booking.package?.name}
          price={servicePrice}
          extraCharge={booking.extra_charge}
        />

        {/* PHOTOS */}

        <ServicePhotos
          beforePhotos={beforePhotos}
          afterPhotos={afterPhotos}
          loading={loadingPhotos}
          error={photoError}
          onRefresh={() => setPhotoRefresh((value) => value + 1)}
          onError={setPhotoError}
        />

        <ValidationStatus completed={completed} disputed={disputed} />
        {completed && booking.databaseBookingId && booking.status !== "payment_completed" && <CompletionPayment bookingId={booking.databaseBookingId} onPaid={updateStatus} />}
        {confirmError && <p role="alert" className="mt-4 text-red-700">{confirmError}</p>}
        {disputed && <p role="status" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Your report is with Admin for review. Partner earnings and payouts are on hold until the dispute is resolved.</p>}
        {!completed && !disputed && booking.databaseBookingId && (serviceValidated ? <div className="mt-5 space-y-3">
          <button disabled={confirming} onClick={confirm} className="rounded-xl bg-green-600 px-6 py-3 font-semibold text-white disabled:opacity-50">{confirming ? "Confirming…" : "Confirm service completed"}</button>
          {!showReport && <button type="button" onClick={() => setShowReport(true)} className="ml-2 rounded-xl border border-red-200 px-5 py-3 font-semibold text-red-700">Report a problem</button>}
          {showReport && <form onSubmit={reportIssue} className="rounded-2xl border border-red-200 bg-white p-4">
            <label htmlFor="service-issue-reason" className="block text-sm font-semibold text-slate-800">What was not completed successfully?</label>
            <textarea id="service-issue-reason" required minLength={5} maxLength={1000} value={reportReason} onChange={event => setReportReason(event.target.value)} className="mt-2 min-h-24 w-full rounded-xl border border-slate-300 p-3 text-sm" />
            {reportError && <p role="alert" className="mt-2 text-sm text-red-700">{reportError}</p>}
            <div className="mt-3 flex flex-wrap gap-2"><button disabled={reporting} className="rounded-xl bg-red-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{reporting ? "Sending…" : "Submit issue and hold payment"}</button><button type="button" disabled={reporting} onClick={() => { setShowReport(false); setReportError(""); }} className="rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-700 disabled:opacity-50">Cancel</button></div>
          </form>}
        </div> : <p role="status" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Your washer has uploaded the service photos. They will be available for confirmation after the service review.</p>)}
        {["customer_confirmed", "payment_completed", "closed", "completed"].includes(booking.status) && <Link to="/customer/rate-service" className="mt-5 inline-block rounded-xl bg-green-600 px-6 py-3 text-white">Rate your service</Link>}
      </main>
    </div>
  );
}

export default ServiceCompleted;
