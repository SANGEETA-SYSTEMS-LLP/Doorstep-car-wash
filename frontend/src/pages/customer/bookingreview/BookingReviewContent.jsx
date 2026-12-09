import { CalendarDays, Car, Clock3, MapPin, Droplets, Tag } from "lucide-react";
import ReviewCard from "./ReviewCard";
import PriceSummary from "./PriceSummary";

function BookingReviewContent({
  booking,
  showOffers,
  monthlySchedule = [],
  scheduleConfirmed = false,
  scheduleError = "",
  onScheduleConfirmed = () => {},
  servicePrice,
  discount,
  offerDiscount,
  appliedOffer,
  offerCode,
  offerError,
  offerBusy,
  onOfferCodeChange,
  onApplyOffer,
  onRemoveOffer,
  total,
  taxAmount,
  paymentError,
  processing,
  onContinue,
  navigate,
}) {
  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_0.6fr]">
          <div className="space-y-5">
            <ReviewCard
              icon={<MapPin />}
              title="Service Location"
            >
              <p className="font-bold">
                {booking.location?.name || "Location not selected"}
              </p>

              <p className="mt-1 text-sm text-slate-500">
                {booking.address?.tower || "Tower not selected"}
                {booking.address?.flatNumber &&
                  `, Flat ${booking.address.flatNumber}`}
              </p>

              <p className="text-sm text-slate-500">
                {booking.location?.address || ""}
              </p>

              {booking.address?.landmark && (
                <p className="mt-1 text-sm text-slate-500">
                  Landmark: {booking.address.landmark}
                </p>
              )}
            </ReviewCard>

            <ReviewCard
              icon={<Car />}
              title="Vehicle"
            >
              <p className="font-bold">
                {booking.vehicle?.name || "Vehicle not selected"}
              </p>

              <p className="mt-1 text-sm text-slate-500">
                {booking.vehicle
                  ? `${booking.vehicle.type} • ${booking.vehicle.colour} • ${booking.vehicle.number}`
                  : ""}
              </p>
            </ReviewCard>

            <ReviewCard
              icon={<Droplets />}
              title="Wash Package"
            >
              <div className="flex justify-between">
                <div>
                  <p className="font-bold">
                    {booking.package?.name || "Package not selected"}
                  </p>

                  <p className="mt-1 text-sm text-slate-500">
                    Exterior wash service · GST extra
                  </p>
                </div>

                <p className="font-bold">
                  ₹{booking.package?.price || 0}
                </p>
              </div>
            </ReviewCard>

            <ReviewCard
              icon={<CalendarDays />}
              title="Schedule"
            >
              {monthlySchedule.length > 0 ? <>
                <p className="mb-3 text-sm text-slate-600">Your {monthlySchedule.length} monthly washes are planned at {booking.schedule?.time}. Please confirm these dates.</p>
                <ol className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">{monthlySchedule.map(visit => <li key={visit.wash_number} className="rounded-lg bg-slate-50 px-3 py-2 text-sm"><span className="font-semibold">Wash {visit.wash_number}:</span> {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(`${visit.scheduled_date}T12:00:00+05:30`))} · {booking.schedule?.time}</li>)}</ol>
                <label id="monthly-schedule-confirm" tabIndex={-1} className="mt-4 flex cursor-pointer items-start gap-3 rounded-lg border border-green-100 bg-green-50 p-3 text-sm text-green-950"><input type="checkbox" checked={scheduleConfirmed} onChange={event => onScheduleConfirmed(event.target.checked)} className="mt-1 h-4 w-4 accent-green-800"/><span>I have reviewed and confirm all monthly wash dates and times above.</span></label>
                {scheduleError && <p role="alert" className="mt-2 text-sm text-red-700">{scheduleError}</p>}
              </> : <>
              <div className="flex flex-wrap gap-5">
                <p className="flex items-center gap-2 font-semibold">
                  <CalendarDays
                    size={17}
                    className="text-slate-400"
                  />
                  {booking.schedule?.date
                    ? `${booking.schedule.date.date} ${booking.schedule.date.month} 2026`
                    : "Date not selected"}
                </p>

                <p className="flex items-center gap-2 font-semibold">
                  <Clock3
                    size={17}
                    className="text-slate-400"
                  />
                  {booking.schedule?.time || "Time not selected"}
                </p>
              </div>
              </>}
            </ReviewCard>

            {showOffers && <ReviewCard icon={<Tag />} title="Offer code">
              {appliedOffer ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-emerald-700"><span className="font-semibold">{appliedOffer.code}</span> applied · save ₹{offerDiscount}</p>
                  <button type="button" onClick={onRemoveOffer} className="text-sm font-semibold text-slate-600 underline">Remove</button>
                </div>
              ) : (
                <form onSubmit={onApplyOffer} className="flex flex-col gap-3 sm:flex-row">
                  <input value={offerCode} onChange={(event) => onOfferCodeChange(event.target.value.toUpperCase())} aria-label="Offer code" placeholder="Enter offer code" maxLength={40} className="min-h-11 flex-1 rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-slate-500" />
                  <button type="submit" disabled={offerBusy || !offerCode.trim()} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-800 disabled:opacity-50">{offerBusy ? "Checking…" : "Apply offer"}</button>
                </form>
              )}
              {offerError && <p role="alert" className="mt-3 text-sm text-red-700">{offerError}</p>}
            </ReviewCard>}
          </div>

          {/* PAYMENT SUMMARY */}

          <PriceSummary
            booking={booking}
            servicePrice={servicePrice}
            discount={discount}
            offerDiscount={offerDiscount}
            appliedOffer={appliedOffer}
            total={total}
            taxAmount={taxAmount}
            paymentError={paymentError}
            processing={processing}
            onContinue={onContinue}
            navigate={navigate}
          />
        </div>
  );
}

export default BookingReviewContent;
