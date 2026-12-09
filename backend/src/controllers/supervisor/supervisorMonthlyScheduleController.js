import { supabaseAdmin as db } from "../../config/supabase.js";
import { isWithinSupervisorArea } from "../../services/supervisor/supervisorServiceArea.js";

const activeBookingStatuses = ["pending", "payment_completed", "confirmed", "finding_washer", "washer_assigned", "washer_on_the_way", "washer_arrived", "otp_verified", "service_started", "service_completed"];

function slotFor(date, time, durationMinutes = 60) {
  const start = Date.parse(`${date}T${String(time || "").slice(0, 8)}+05:30`);
  return Number.isFinite(start) ? { start, end: start + Math.max(1, Number(durationMinutes) || 60) * 60_000 } : null;
}

function overlaps(first, second) {
  return first && second && first.start < second.end && second.start < first.end;
}

function shiftDate(date, days) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

async function washerHasScheduleConflict(washerId, visit, targetDurationMinutes) {
  const target = slotFor(visit.scheduled_date, visit.scheduled_start_time, targetDurationMinutes);
  if (!target) return false;
  const fromDate = shiftDate(visit.scheduled_date, -1);
  const throughDate = shiftDate(visit.scheduled_date, 1);
  const [bookingRows, monthlyRows] = await Promise.all([
    db.from("bookings").select("id,scheduled_date,scheduled_start_time,package_id,status")
      .eq("assigned_washer_id", washerId).in("status", activeBookingStatuses)
      .gte("scheduled_date", fromDate).lte("scheduled_date", throughDate),
    db.from("monthly_wash_schedules").select("id,booking_id,scheduled_date,scheduled_start_time,status")
      .eq("assigned_washer_id", washerId).gte("scheduled_date", fromDate).lte("scheduled_date", throughDate)
      .not("status", "in", "(cancelled,completed)"),
  ]);
  if (bookingRows.error) throw bookingRows.error;
  if (monthlyRows.error) throw monthlyRows.error;

  const bookings = (bookingRows.data || []).filter(row => row.id !== visit.booking_id);
  const packageIds = [...new Set(bookings.map(row => row.package_id).filter(Boolean))];
  const packageResult = packageIds.length
    ? await db.from("service_packages").select("id,duration_minutes").in("id", packageIds)
    : { data: [], error: null };
  if (packageResult.error) throw packageResult.error;
  const packageDurations = new Map((packageResult.data || []).map(item => [item.id, item.duration_minutes]));
  const bookingConflict = bookings.some(row => overlaps(target, slotFor(row.scheduled_date, row.scheduled_start_time, packageDurations.get(row.package_id))));
  if (bookingConflict) return true;

  const linkedMonthlyBookings = [...new Set((monthlyRows.data || []).filter(row => row.id !== visit.id).map(row => row.booking_id))];
  const monthlyBookingPackages = linkedMonthlyBookings.length
    ? await db.from("bookings").select("id,package_id").in("id", linkedMonthlyBookings)
    : { data: [], error: null };
  if (monthlyBookingPackages.error) throw monthlyBookingPackages.error;
  const monthlyPackageIds = [...new Set((monthlyBookingPackages.data || []).map(row => row.package_id).filter(Boolean))];
  const monthlyPackages = monthlyPackageIds.length
    ? await db.from("service_packages").select("id,duration_minutes").in("id", monthlyPackageIds)
    : { data: [], error: null };
  if (monthlyPackages.error) throw monthlyPackages.error;
  const monthlyDurations = new Map((monthlyPackages.data || []).map(item => [item.id, item.duration_minutes]));
  const durationByBooking = new Map((monthlyBookingPackages.data || []).map(row => [row.id, monthlyDurations.get(row.package_id)]));
  return (monthlyRows.data || []).some(row => row.id !== visit.id
    && overlaps(target, slotFor(row.scheduled_date, row.scheduled_start_time, durationByBooking.get(row.booking_id))));
}

export async function listSupervisorMonthlySchedules(req, res, next) {
  try {
    const { data: visits, error } = await db.from("monthly_wash_schedules")
      .select("id,booking_id,wash_number,scheduled_date,scheduled_start_time,status,assigned_washer_id")
      .neq("status", "cancelled").order("scheduled_date", { ascending: true });
    if (error) throw error;
    const bookingIds = [...new Set((visits || []).map(visit => visit.booking_id))];
    const bookingRows = bookingIds.length ? await db.from("bookings")
      .select("id,booking_number,customer_id,vehicle_id,package_id,service_address,latitude,longitude,status")
      .in("id", bookingIds) : { data: [], error: null };
    if (bookingRows.error) throw bookingRows.error;
    const rows = bookingRows.data || [];
    const assignedWasherIds = [...new Set((visits || []).map(visit => visit.assigned_washer_id).filter(Boolean))];
    const [customersResult, vehiclesResult, packagesResult] = await Promise.all([
      rows.length ? db.from("customers").select("id,user_id").in("id", rows.map(row => row.customer_id)) : { data: [], error: null },
      rows.length ? db.from("vehicles").select("id,brand,model,vehicle_type,vehicle_number").in("id", rows.map(row => row.vehicle_id)) : { data: [], error: null },
      rows.length ? db.from("service_packages").select("id,name,vehicle_type,price,duration_minutes").in("id", rows.map(row => row.package_id)) : { data: [], error: null },
    ]);
    if (customersResult.error) throw customersResult.error;
    if (vehiclesResult.error) throw vehiclesResult.error;
    if (packagesResult.error) throw packagesResult.error;
    const userIds = [...new Set((customersResult.data || []).map(customer => customer.user_id).filter(Boolean))];
    const profilesResult = userIds.length ? await db.from("profiles").select("id,full_name,phone").in("id", userIds) : { data: [], error: null };
    if (profilesResult.error) throw profilesResult.error;
    const assignedWashersResult = assignedWasherIds.length
      ? await db.from("washers").select("id,user_id,status,is_verified").in("id", assignedWasherIds)
      : { data: [], error: null };
    if (assignedWashersResult.error) throw assignedWashersResult.error;
    const washerUserIds = [...new Set((assignedWashersResult.data || []).map(washer => washer.user_id).filter(Boolean))];
    const washerProfilesResult = washerUserIds.length
      ? await db.from("profiles").select("id,full_name,phone").in("id", washerUserIds)
      : { data: [], error: null };
    if (washerProfilesResult.error) throw washerProfilesResult.error;
    const customers = new Map((customersResult.data || []).map(customer => [customer.id, customer]));
    const vehicles = new Map((vehiclesResult.data || []).map(vehicle => [vehicle.id, vehicle]));
    const packages = new Map((packagesResult.data || []).map(servicePackage => [servicePackage.id, servicePackage]));
    const profiles = new Map((profilesResult.data || []).map(profile => [profile.id, profile]));
    const washerProfiles = new Map((washerProfilesResult.data || []).map(profile => [profile.id, profile]));
    const washers = new Map((assignedWashersResult.data || []).map(washer => [washer.id, {
      id: washer.id,
      name: washerProfiles.get(washer.user_id)?.full_name || "Assigned washer",
      phone: washerProfiles.get(washer.user_id)?.phone || null,
      availability: washer.status,
      verified: washer.is_verified,
    }]));
    const bookings = new Map(rows.map(booking => {
      const customer = customers.get(booking.customer_id);
      return [booking.id, { ...booking, customer: profiles.get(customer?.user_id) || null, vehicle: vehicles.get(booking.vehicle_id) || null, package: packages.get(booking.package_id) || null }];
    }));
    let schedules = (visits || []).map(visit => ({ ...visit, washer: washers.get(visit.assigned_washer_id) || null, booking: bookings.get(visit.booking_id) })).filter(visit => visit.booking);
    if (req.profile?.role === "supervisor") schedules = schedules.filter(visit => isWithinSupervisorArea(visit.booking, req.supervisorArea));
    return res.json({ schedules });
  } catch (error) { return next(error); }
}

export async function assignMonthlyScheduleWasher(req, res, next) {
  try {
    const { scheduleId } = req.params;
    const { washerId } = req.body || {};
    if (!/^[0-9a-f-]{36}$/i.test(scheduleId || "") || !/^[0-9a-f-]{36}$/i.test(washerId || "")) return res.status(400).json({ message: "Choose a valid monthly wash and washer." });
    const { data: visit, error: visitError } = await db.from("monthly_wash_schedules")
      .select("id,booking_id,wash_number,scheduled_date,scheduled_start_time,status,assigned_washer_id")
      .eq("id", scheduleId).maybeSingle();
    if (visitError) throw visitError;
    if (!visit) return res.status(404).json({ message: "Monthly wash not found." });
    const { data: booking, error: bookingError } = await db.from("bookings")
      .select("id,customer_id,booking_number,latitude,longitude,service_address,status,package_id")
      .eq("id", visit.booking_id).maybeSingle();
    if (bookingError) throw bookingError;
    if (!booking || (req.profile?.role === "supervisor" && !isWithinSupervisorArea(booking, req.supervisorArea))) return res.status(404).json({ message: "Monthly wash not found in your service area." });
    if (!['payment_completed','confirmed','finding_washer'].includes(booking.status)) return res.status(409).json({ message: "Monthly washes become assignable after payment is confirmed." });
    if (visit.status !== "pending_assignment" || visit.assigned_washer_id) return res.status(409).json({ message: "This monthly wash is already assigned or no longer available." });
    const visitStart = slotFor(visit.scheduled_date, visit.scheduled_start_time, 1)?.start;
    if (!visitStart || visitStart <= Date.now()) return res.status(409).json({ message: "This wash's scheduled time has passed. Assign a washer to an upcoming visit instead." });
    const washerQuery = db.from("washers").select("id,user_id,supervisor_id,is_active,is_verified").eq("id", washerId).eq("is_active", true).eq("is_verified", true);
    if (req.profile?.role === "supervisor") washerQuery.eq("supervisor_id", req.user.id);
    const { data: washer, error: washerError } = await washerQuery.maybeSingle();
    if (washerError) throw washerError;
    if (!washer) return res.status(400).json({ message: "Select an active, verified washer linked to your supervisor account." });
    const { data: servicePackage, error: packageError } = await db.from("service_packages")
      .select("duration_minutes").eq("id", booking.package_id).maybeSingle();
    if (packageError) throw packageError;
    if (await washerHasScheduleConflict(washer.id, visit, servicePackage?.duration_minutes)) {
      return res.status(409).json({ message: "This washer already has a scheduled job during this wash time. Choose an available washer for this visit." });
    }
    const { data: assigned, error: updateError } = await db.from("monthly_wash_schedules")
      .update({ assigned_washer_id: washer.id, status: "assigned", assigned_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", visit.id).eq("status", "pending_assignment").is("assigned_washer_id", null)
      .select("id,booking_id,wash_number,scheduled_date,scheduled_start_time,status,assigned_washer_id").maybeSingle();
    if (updateError) throw updateError;
    if (!assigned) return res.status(409).json({ message: "This monthly wash was assigned by another operator. Refresh the schedule." });
    const { error: notificationError } = await db.from("customer_notifications").insert({
      customer_id: booking.customer_id, booking_id: booking.id, booking_number: booking.booking_number,
      event_type: "monthly_wash_assigned", title: "Washer assigned to a monthly wash",
      message: `A washer has been assigned to monthly wash ${visit.wash_number}, scheduled for ${visit.scheduled_date} at ${visit.scheduled_start_time.slice(0, 5)}.`,
    });
    if (notificationError) console.error("Monthly wash assigned but customer notification failed:", {
      code: typeof notificationError.code === "string" ? notificationError.code : undefined,
      name: typeof notificationError.name === "string" ? notificationError.name : "Error",
    });
    return res.json({ success: true, schedule: assigned, customerNotified: !notificationError });
  } catch (error) { return next(error); }
}
