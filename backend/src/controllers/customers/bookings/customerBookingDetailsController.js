import { supabaseAdmin } from "../../../config/supabase.js";
import { getCustomerBooking, uuidPattern } from "./customerBookingAccess.js";

import { referenceId } from "../../../../../shared/referenceId.mjs";

export async function getCustomerBookingDetails(req, res) {
  try {
    const { bookingId } = req.params;
    if (!uuidPattern.test(bookingId || "")) {
      return res.status(400).json({ message: "Invalid booking ID." });
    }

    const booking = await getCustomerBooking(bookingId, req.user.id);
    if (!booking) {
      return res.status(404).json({ message: "Booking not found." });
    }

    const [vehicleResult, packageResult, monthlyScheduleResult] = await Promise.all([
      booking.vehicle_id
        ? supabaseAdmin
          .from("vehicles")
          .select("id, brand, model, vehicle_number, vehicle_type, colour")
          .eq("id", booking.vehicle_id)
          .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      booking.package_id
        ? supabaseAdmin
          .from("service_packages")
          .select("id, name, description, price, duration_minutes")
          .eq("id", booking.package_id)
          .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabaseAdmin.from("monthly_wash_schedules")
        .select("id,wash_number,scheduled_date,scheduled_start_time,status,assigned_washer_id,review_skipped_at")
        .eq("booking_id", booking.id).order("wash_number", { ascending: true }),
    ]);

    if (vehicleResult.error) throw vehicleResult.error;
    if (packageResult.error) throw packageResult.error;
    if (monthlyScheduleResult.error) throw monthlyScheduleResult.error;

    const monthlyVisits = monthlyScheduleResult.data || [];
    const monthlyWasherIds = [...new Set(monthlyVisits.map(visit => visit.assigned_washer_id).filter(Boolean))];
    const monthlyWasherResult = monthlyWasherIds.length
      ? await supabaseAdmin.from("washers").select("id,user_id,rating,jobs_completed,status").in("id", monthlyWasherIds)
      : { data: [], error: null };
    if (monthlyWasherResult.error) throw monthlyWasherResult.error;
    const monthlyWashers = new Map((monthlyWasherResult.data || []).map(record => [record.id, record]));
    const monthlyWasherUserIds = [...new Set((monthlyWasherResult.data || []).map(record => record.user_id).filter(Boolean))];
    const monthlyWasherProfilesResult = monthlyWasherUserIds.length
      ? await supabaseAdmin.from("profiles").select("id,full_name,phone,avatar_url").in("id", monthlyWasherUserIds)
      : { data: [], error: null };
    if (monthlyWasherProfilesResult.error) throw monthlyWasherProfilesResult.error;
    const monthlyWasherProfiles = new Map((monthlyWasherProfilesResult.data || []).map(profile => [profile.id, profile]));
    const enrichedMonthlyVisits = monthlyVisits.map(visit => {
      const assigned = monthlyWashers.get(visit.assigned_washer_id);
      const profile = monthlyWasherProfiles.get(assigned?.user_id);
      const canShareWasher = assigned && !["assigned", "pending_assignment", "cancelled"].includes(visit.status);
      return {
        ...visit,
        photos: [],
        review: null,
        washer: canShareWasher ? {
          id: assigned.id,
          user_id: assigned.user_id,
          referenceId: referenceId("WSH", assigned.user_id),
          name: profile?.full_name || "Washer Partner",
          phone: profile?.phone || null,
          avatarUrl: profile?.avatar_url || null,
          rating: assigned.rating,
          totalJobs: assigned.jobs_completed,
          availability: assigned.status,
        } : null,
      };
    });

    if (monthlyVisits.length) {
      const [photoResult, reviewResult] = await Promise.all([
        supabaseAdmin.from("monthly_wash_service_photos")
          .select("id,schedule_id,photo_type,photo_url,created_at")
          .in("schedule_id", monthlyVisits.map(visit => visit.id))
          .order("created_at", { ascending: true }),
        supabaseAdmin.from("reviews")
          .select("id,monthly_schedule_id,rating,comment,created_at")
          .eq("customer_id", booking.customer_id)
          .in("monthly_schedule_id", monthlyVisits.map(visit => visit.id)),
      ]);
      if (photoResult.error) throw photoResult.error;
      if (reviewResult.error) throw reviewResult.error;
      const photosByVisit = new Map(monthlyVisits.map(visit => [visit.id, []]));
      await Promise.all((photoResult.data || []).map(async photo => {
        if (typeof photo.photo_url !== "string" || !new RegExp(`^monthly/${photo.schedule_id}/(before|after)/[\\w.-]+\\.(jpg|png|webp)$`, "i").test(photo.photo_url)) return;
        const { data, error } = await supabaseAdmin.storage.from("service-photos").createSignedUrl(photo.photo_url, 600);
        if (error) throw error;
        photosByVisit.get(photo.schedule_id)?.push({ id: photo.id, photo_type: photo.photo_type, url: data.signedUrl, created_at: photo.created_at });
      }));
      const reviewsByVisit = new Map((reviewResult.data || []).map(review => [review.monthly_schedule_id, review]));
      for (const visit of enrichedMonthlyVisits) {
        visit.photos = photosByVisit.get(visit.id) || [];
        visit.review = reviewsByVisit.get(visit.id) || (visit.review_skipped_at ? { skipped_at: visit.review_skipped_at } : null);
      }
    }

    const customerBooking = { ...booking };
    // Legacy service OTP hashes may still be present on existing database rows.
    delete customerBooking.service_otp_hash;
    delete customerBooking.service_otp_expires_at;

    let washer = null;
    if (booking.assigned_washer_id) {
      const { data: washerRecord, error: washerError } = await supabaseAdmin
        .from("washers")
        .select("id, user_id, rating, jobs_completed, status")
        .eq("id", booking.assigned_washer_id)
        .maybeSingle();

      if (washerError) throw washerError;
      if (!washerRecord) {
        throw new Error("Assigned washer details are unavailable.");
      }

      const { data: washerProfile, error: profileError } = await supabaseAdmin
        .from("profiles")
        .select("full_name, phone, avatar_url")
        .eq("id", washerRecord.user_id)
        .maybeSingle();

      if (profileError) throw profileError;

      washer = {
        id: washerRecord.id,
        user_id: washerRecord.user_id,
        referenceId: referenceId("WSH", washerRecord.user_id),
        name: washerProfile?.full_name || "Washer Partner",
        phone: washerProfile?.phone || null,
        avatarUrl: washerProfile?.avatar_url || null,
        rating: washerRecord.rating,
        totalJobs: washerRecord.jobs_completed,
        status: washerRecord.status,
      };
    }

    return res.json({
      success: true,
      booking: {
        ...customerBooking,
        vehicle: vehicleResult.data,
        package: packageResult.data,
        monthly_schedule: enrichedMonthlyVisits,
        washer,
      },
    });
  } catch (error) {
    console.error("Get customer booking details:", error);
    return res.status(500).json({
      message: "Unable to load booking details.",
    });
  }
}

export async function getCustomerBookingByNumber(req, res) {
  try {
    const bookingNumber = typeof req.params.bookingNumber === "string" ? req.params.bookingNumber.trim() : "";
    if (!/^[A-Z0-9-]{3,64}$/i.test(bookingNumber)) {
      return res.status(400).json({ message: "Invalid booking number." });
    }
    const { data: customer, error: customerError } = await supabaseAdmin.from("customers")
      .select("id").eq("user_id", req.user.id).maybeSingle();
    if (customerError) throw customerError;
    if (!customer) return res.status(404).json({ message: "Booking not found." });
    const { data: booking, error } = await supabaseAdmin.from("bookings")
      .select("id,booking_number,status,scheduled_date,scheduled_start_time,service_address,total_amount,vehicle_id,package_id")
      .eq("booking_number", bookingNumber).eq("customer_id", customer.id).maybeSingle();
    if (error) throw error;
    if (!booking) return res.status(404).json({ message: "Booking not found." });
    return res.json({ success: true, booking });
  } catch (error) {
    console.error("Get customer booking by number failed", {
      name: typeof error?.name === "string" ? error.name : "Error",
      code: typeof error?.code === "string" ? error.code : undefined,
    });
    return res.status(500).json({ message: "Unable to load booking details." });
  }
}

export async function getTrackingWasherLocation(req, res) {
  if (!uuidPattern.test(req.params.bookingId || "")) return res.status(400).json({ message: "Invalid booking ID." });
  try {
    const booking = await getCustomerBooking(req.params.bookingId, req.user.id);
    if (!booking) return res.status(404).json({ message: "Booking not found." });
    if (!booking.assigned_washer_id || !["washer_assigned", "washer_on_the_way", "washer_arrived", "otp_verified", "service_started"].includes(booking.status)) {
      return res.json({ location: null });
    }
    const { data, error } = await supabaseAdmin.from("washer_locations")
      .select("latitude,longitude,heading,speed,updated_at")
      .eq("washer_id", booking.assigned_washer_id).maybeSingle();
    if (error) throw error;
    return res.json({ location: data || null });
  } catch (error) {
    console.error("Customer washer location lookup failed", {
      name: typeof error?.name === "string" ? error.name : "Error",
      code: typeof error?.code === "string" ? error.code : undefined,
    });
    return res.status(500).json({ message: "Unable to load the washer's location." });
  }
}

