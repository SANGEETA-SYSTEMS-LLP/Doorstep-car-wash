import { supabaseAdmin as db } from "../../config/supabase.js";
import { referenceId } from "../../../../shared/referenceId.mjs";
export const activeJobStatuses = ["washer_assigned", "washer_on_the_way", "washer_arrived", "otp_verified", "service_started", "service_completed"];
const bookingColumns = "id, booking_number, customer_id, address_id, vehicle_id, package_id, assigned_washer_id, scheduled_date, scheduled_start_time, status, service_validated_at, total_amount, customer_notes, service_address, latitude, longitude, tower, flat_number, landmark, created_at";

export async function washerForUser(userId) {
  const { data, error } = await db.from("washers").select("id, user_id, status, is_active, is_verified, rating, jobs_completed").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) throw Object.assign(new Error("Washer profile not found."), { status: 404 });
  if (!data.is_active) throw Object.assign(new Error("Your washer account is inactive."), { status: 403 });
  return { ...data, referenceId: referenceId("WSH", data.user_id) };
}

async function records(table, ids, columns) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Map();
  const { data, error } = await db.from(table).select(columns).in("id", unique);
  if (error) throw error;
  return new Map((data || []).map(row => [row.id, row]));
}

export async function hydrateWasherJobs(bookings, washer) {
  if (!bookings.length) return [];
  const [customers, addresses, vehicles, packages] = await Promise.all([
    records("customers", bookings.map(b => b.customer_id), "id, user_id"),
    records("customer_addresses", bookings.map(b => b.address_id), "*"),
    records("vehicles", bookings.map(b => b.vehicle_id), "id, brand, model, vehicle_type, vehicle_number, colour"),
    records("service_packages", bookings.map(b => b.package_id), "id, name, description, duration_minutes"),
  ]);
  const profiles = await records("profiles", [...customers.values()].map(c => c.user_id), "id, full_name, phone");
  const { data: payments, error } = await db.from("payments").select("booking_id, status, payment_method, created_at").in("booking_id", bookings.map(b => b.id)).order("created_at", { ascending: false });
  if (error) throw error;
  return bookings.map(booking => {
    const customer = customers.get(booking.customer_id);
    const profile = profiles.get(customer?.user_id);
    const address = addresses.get(booking.address_id);
    const paymentRows = (payments || []).filter(p => p.booking_id === booking.id);
    const payment = paymentRows.find(p => ["paid", "captured", "success", "completed"].includes(p.status)) || paymentRows[0];
    const fullAddress = [
      booking.service_address || address?.address_line,
      booking.tower || address?.tower,
      booking.flat_number || address?.flat_number,
      booking.landmark || address?.landmark,
      address?.city,
      address?.state,
      address?.postal_code,
    ].filter(Boolean).join(", ");
    return {
      ...booking,
      // Older acceptance RPCs kept payment_completed as the booking status.
      // An accepted, assigned job must enter the operational flow at Assigned.
      status: booking.status === "payment_completed" && booking.assigned_washer_id && !booking.service_validated_at
        ? "washer_assigned"
        : booking.status,
      customer: { name: profile?.full_name || "Customer", phone: profile?.phone || null, referenceId: referenceId("CUS", customer?.user_id) },
      washerReferenceId: washer.referenceId,
      vehicle: vehicles.get(booking.vehicle_id) || null,
      package: packages.get(booking.package_id) || null,
      // A booking's saved coordinates are its service-location snapshot. The
      // customer's address can be edited later and must not move this job.
      location: { name: booking.service_address || address?.address_line || "Service location", address: fullAddress || "Address unavailable", latitude: booking.latitude ?? address?.latitude ?? null, longitude: booking.longitude ?? address?.longitude ?? null },
      payment: { status: payment?.status || "Not recorded", method: payment?.payment_method || "Not recorded" },
    };
  });
}

export async function washerWorkspace(userId) {
  const washer = await washerForUser(userId);
  const now = new Date().toISOString();
  const [payoutResult, offersResult, jobsResult, monthlyResult] = await Promise.all([
    db.from("washer_payout_accounts").select("washer_id,account_label,destination_encrypted,fund_account_id").eq("washer_id", washer.id).maybeSingle(),
    db.from("booking_assignments").select("id, booking_id, washer_id, status, distance_km, expires_at, offered_at").eq("washer_id", washer.id).eq("status", "pending").gt("expires_at", now).order("offered_at", { ascending: true }),
    db.from("bookings").select(bookingColumns).eq("assigned_washer_id", washer.id).order("scheduled_date", { ascending: false }).limit(100),
    db.from("monthly_wash_schedules").select("id,booking_id,wash_number,scheduled_date,scheduled_start_time,status,assigned_at,washer_accepted_at,washer_arrived_at,service_started_at,washing_completed_at,completed_at").eq("assigned_washer_id", washer.id).in("status", ["assigned", "accepted", "washer_on_the_way", "arrived", "service_started", "washing_complete", "completed"]).order("scheduled_date", { ascending: true }).limit(100),
  ]);
  if (payoutResult.error) throw payoutResult.error;
  if (offersResult.error) throw offersResult.error;
  if (jobsResult.error) throw jobsResult.error;
  if (monthlyResult.error) throw monthlyResult.error;
  const payoutAccountConfigured = Boolean(payoutResult.data?.account_label && (payoutResult.data.destination_encrypted || payoutResult.data.fund_account_id));
  const offers = offersResult.data || [];
  const offerBookings = await records("bookings", offers.map(o => o.booking_id), bookingColumns);
  const eligibleOffers = offers.filter(o => {
    const booking = offerBookings.get(o.booking_id);
    // Supervisor offers move paid bookings to finding_washer before acceptance.
    return payoutAccountConfigured && washer.is_verified && booking && !booking.assigned_washer_id
      && ["payment_completed", "finding_washer"].includes(booking.status);
  });
  const all = new Map((jobsResult.data || []).map(b => [b.id, b]));
  eligibleOffers.forEach(o => all.set(o.booking_id, offerBookings.get(o.booking_id)));
  const enriched = new Map((await hydrateWasherJobs([...all.values()], washer)).map(b => [b.id, b]));
  const monthlyVisits = monthlyResult.data || [];
  const monthlyBookings = await records("bookings", monthlyVisits.map(visit => visit.booking_id), bookingColumns);
  const monthlyDetails = await hydrateWasherJobs([...monthlyBookings.values()], washer);
  const detailById = new Map(monthlyDetails.map(booking => [booking.id, booking]));
  const { data: monthlyPhotos, error: monthlyPhotoError } = monthlyVisits.length
    ? await db.from("monthly_wash_service_photos").select("id,schedule_id,photo_type,photo_url,created_at").in("schedule_id", monthlyVisits.map(visit => visit.id)).order("created_at", { ascending: true })
    : { data: [], error: null };
  if (monthlyPhotoError) throw monthlyPhotoError;
  const photosByVisit = new Map(monthlyVisits.map(visit => [visit.id, []]));
  await Promise.all((monthlyPhotos || []).map(async photo => {
    if (typeof photo.photo_url !== "string" || !new RegExp(`^monthly/${photo.schedule_id}/(before|after)/[\\w.-]+\\.(jpg|png|webp)$`, "i").test(photo.photo_url)) return;
    const { data, error } = await db.storage.from("service-photos").createSignedUrl(photo.photo_url, 600);
    if (error) throw error;
    photosByVisit.get(photo.schedule_id)?.push({ id: photo.id, type: photo.photo_type, url: data.signedUrl, created_at: photo.created_at });
  }));
  return { washer, payoutAccountConfigured, assignments: eligibleOffers.map(o => ({ ...o, booking: enriched.get(o.booking_id) })), jobs: (jobsResult.data || []).map(b => enriched.get(b.id)), monthlyVisits: monthlyVisits.map(visit => ({ ...visit, photos: photosByVisit.get(visit.id) || [], booking: detailById.get(visit.booking_id) })) };
}

export async function washerBooking(userId, bookingId) {
  const washer = await washerForUser(userId);
  // Accepted ownership is checked before customer/contact data is fetched.
  const { data: booking, error } = await db.from("bookings").select(bookingColumns).eq("id", bookingId).eq("assigned_washer_id", washer.id).maybeSingle();
  if (error) throw error;
  if (!booking) throw Object.assign(new Error("Assigned booking not found."), { status: 404 });
  return (await hydrateWasherJobs([booking], washer))[0];
}
