import { supabaseAdmin } from "../../config/supabase.js";

export async function getCustomerBooking(bookingId, userId) {
  const { data: customer, error: customerError } = await supabaseAdmin.from("customers").select("id").eq("user_id", userId).maybeSingle();
  if (customerError) throw customerError;
  if (!customer) return null;
  const { data, error } = await supabaseAdmin.from("bookings").select("id, customer_id, assigned_washer_id, status").eq("id", bookingId).eq("customer_id", customer.id).maybeSingle();
  if (error) throw error;
  return data;
}
export async function getBookingWasher(booking) {
  if (!booking.assigned_washer_id) throw new Error("This booking does not have an assigned washer.");
  const { data, error } = await supabaseAdmin.from("washers").select("id").eq("id", booking.assigned_washer_id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Assigned washer not found.");
  return data;
}

export async function getCustomerMonthlyVisit(visitId, userId) {
  const { data: customer, error: customerError } = await supabaseAdmin.from("customers").select("id").eq("user_id", userId).maybeSingle();
  if (customerError) throw customerError;
  if (!customer) return null;
  const { data: visit, error } = await supabaseAdmin.from("monthly_wash_schedules")
    .select("id,booking_id,assigned_washer_id,status,customer_id:bookings!inner(customer_id)")
    .eq("id", visitId).eq("bookings.customer_id", customer.id).maybeSingle();
  if (error) throw error;
  return visit ? { ...visit, customer_id: customer.id } : null;
}

export async function closeMonthlyVisitWasher(visit, washer) {
  const now = new Date().toISOString();
  const { data: confirmed, error } = await supabaseAdmin.from("monthly_wash_schedules")
    .update({ customer_confirmed_at: now, updated_at: now })
    .eq("id", visit.id).eq("status", "completed").is("customer_confirmed_at", null)
    .select("id").maybeSingle();
  if (error) throw error;
  if (!confirmed) throw new Error("This monthly wash has already been confirmed or is no longer available to review.");
  const { data: active, error: activeError } = await supabaseAdmin.from("monthly_wash_schedules")
    .select("id").eq("assigned_washer_id", washer.id)
    .in("status", ["assigned", "accepted", "washer_on_the_way", "arrived", "service_started", "washing_complete"])
    .limit(1);
  if (activeError) throw activeError;
  if (!active?.length) {
    const { error: washerError } = await supabaseAdmin.from("washers").update({ status: "available", updated_at: now }).eq("id", washer.id);
    if (washerError) throw washerError;
  }
}

export async function skipMonthlyVisitReview(visit) {
  const now = new Date().toISOString();
  const { data, error } = await supabaseAdmin.from("monthly_wash_schedules")
    .update({ review_skipped_at: now, updated_at: now })
    .eq("id", visit.id).eq("status", "completed").is("review_skipped_at", null).select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("This monthly wash has already been reviewed or skipped.");
}

export async function closeBookingAndReleaseWasher(
  booking,
  washer
) {
  const now =
    new Date().toISOString();

  if (["customer_confirmed", "payment_completed"].includes(booking.status)) {
    const {
      data: closedBooking,
      error: closeError,
    } = await supabaseAdmin
      .from("bookings")
      .update({
        status: "closed",
        closed_at: now,
        updated_at: now,
      })
      .eq("id", booking.id)
      .eq("status", booking.status)
      .select("id")
      .maybeSingle();

    if (closeError) {
      throw closeError;
    }

    if (!closedBooking) {
      const {
        data: currentBooking,
        error: currentBookingError,
      } = await supabaseAdmin
        .from("bookings")
        .select("status")
        .eq("id", booking.id)
        .maybeSingle();

      if (currentBookingError) {
        throw currentBookingError;
      }

      if (currentBooking?.status !== "closed") {
        throw new Error(
          "Booking status changed before it could be closed."
        );
      }
    }
  } else if (booking.status !== "closed") {
    throw new Error("Service must be confirmed before the booking can be closed.");
  }

  const {
    error: washerUpdateError,
  } = await supabaseAdmin
    .from("washers")
    .update({
      status: "available",
      updated_at: now,
    })
    .eq("id", washer.id);

  if (washerUpdateError) {
    throw washerUpdateError;
  }
}

