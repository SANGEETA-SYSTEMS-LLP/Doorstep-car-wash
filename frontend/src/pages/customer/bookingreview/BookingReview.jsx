import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import BookingSteps from "../../../components/booking/BookingSteps";
import BookingReviewContent from "./BookingReviewContent";
import usePaymentWorkflow from "../payment/usePaymentWorkflow";
import { useBooking } from "../../../context/BookingContext";
import { validateCustomerOffer } from "../../../services/customer/customerOfferService";
import { getCheckoutPriceBreakdown, isGstInclusivePackage, GST_RATE_PERCENT } from "../../../services/payments/checkoutPricing";
import { createMonthlyWashSchedule } from "../../../../../shared/monthlySchedule.mjs";

function BookingReview() {
  const { booking, paymentError, processing, handlePayment } = usePaymentWorkflow();
  const { updateBooking } = useBooking();
  const [offerCode, setOfferCode] = useState(booking.promoCode || "");
  const [offerError, setOfferError] = useState("");
  const [offerBusy, setOfferBusy] = useState(false);
  const [scheduleConfirmed, setScheduleConfirmed] = useState(false);
  const [scheduleError, setScheduleError] = useState("");
  const showOffers = booking.package?.billingPeriod === "monthly" || Boolean(booking.package?.washCount);
  const packagePrice = booking.package?.price || 0;
  const taxInclusive = isGstInclusivePackage(booking.package);
  const servicePrice = taxInclusive ? packagePrice * 100 / (100 + GST_RATE_PERCENT) : packagePrice;
  const offerDiscount = Number(booking.appliedOffer?.discountAmount || 0);
  const { discountAmount: discount, automaticDiscountAmount, offerDiscountAmount, taxAmount, totalAmount: total } = getCheckoutPriceBreakdown(packagePrice, offerDiscount, taxInclusive);
  const monthlySchedule = booking.package?.billingPeriod === "monthly" && booking.package?.washCount
    ? createMonthlyWashSchedule(booking.schedule?.date?.iso, booking.schedule?.time, booking.package.washCount)
    : [];

  async function continueToPayment() {
    if (monthlySchedule.length && !scheduleConfirmed) {
      setScheduleError("Please review and confirm all scheduled monthly washes before continuing.");
      document.getElementById("monthly-schedule-confirm")?.focus();
      return;
    }
    setScheduleError("");
    updateBooking({ monthlyScheduleConfirmed: Boolean(monthlySchedule.length) });
    await handlePayment({ monthlyScheduleConfirmed: monthlySchedule.length > 0 });
  }

  useEffect(() => {
    if (showOffers) return;
    if (booking.promoCode || booking.appliedOffer) {
      updateBooking({ promoCode: null, appliedOffer: null });
      setOfferCode("");
    }
    setOfferError("");
  }, [showOffers, booking.promoCode, booking.appliedOffer, updateBooking]);

  const navigate = useNavigate();

  async function applyOffer(event) {
    event.preventDefault();
    setOfferError("");
    if (!booking.vehicle?.id || !booking.package?.id || !booking.schedule?.date?.iso) {
      setOfferError("Choose your vehicle, package, and service date before applying an offer.");
      return;
    }
    if (booking.package.billingPeriod !== "monthly" && !booking.package.washCount) {
      setOfferError("Offers are available only with monthly service packages.");
      return;
    }
    setOfferBusy(true);
    try {
      const offer = await validateCustomerOffer({
        code: offerCode,
        vehicleId: booking.vehicle.id,
        packageId: booking.package.id,
        scheduledDate: booking.schedule.date.iso,
      });
      updateBooking({
        promoCode: offer.code,
        appliedOffer: { code: offer.code, title: offer.title, discountAmount: Number(offer.discount_amount) },
      });
      setOfferCode(offer.code);
    } catch (error) {
      updateBooking({ promoCode: null, appliedOffer: null });
      setOfferError(error.message || "This offer could not be applied.");
    } finally {
      setOfferBusy(false);
    }
  }

  function removeOffer() {
    setOfferCode("");
    setOfferError("");
    updateBooking({ promoCode: null, appliedOffer: null });
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <BookingSteps currentStep={5} />

      <div className="mx-auto max-w-6xl p-6 lg:p-8">
        <button
          onClick={() =>
            navigate("/customer/select-schedule")
          }
          className="flex items-center gap-2 text-sm font-semibold text-slate-500"
        >
          <ArrowLeft size={17} />
          Back
        </button>

        <div className="mt-7">
          <p className="font-semibold text-green-600">
            REVIEW BOOKING
          </p>

          <h1 className="mt-2 text-3xl font-bold">
            Everything look good?
          </h1>

          <p className="mt-2 text-slate-500">
            Review your service information before continuing to
            payment.
          </p>
        </div>

        <BookingReviewContent
          booking={booking}
          showOffers={showOffers}
          monthlySchedule={monthlySchedule}
          scheduleConfirmed={scheduleConfirmed}
          scheduleError={scheduleError}
          onScheduleConfirmed={value => { setScheduleConfirmed(value); setScheduleError(""); }}
          servicePrice={servicePrice}
          discount={discount}
          automaticDiscountAmount={automaticDiscountAmount}
          offerDiscountAmount={offerDiscountAmount}
          offerDiscount={offerDiscount}
          appliedOffer={booking.appliedOffer}
          offerCode={offerCode}
          offerError={offerError}
          offerBusy={offerBusy}
          onOfferCodeChange={setOfferCode}
          onApplyOffer={applyOffer}
          onRemoveOffer={removeOffer}
          total={total}
          taxAmount={taxAmount}
          paymentError={paymentError}
          processing={processing}
          onContinue={continueToPayment}
          navigate={navigate}
        />
      </div>
    </div>
  );
}

export default BookingReview;
