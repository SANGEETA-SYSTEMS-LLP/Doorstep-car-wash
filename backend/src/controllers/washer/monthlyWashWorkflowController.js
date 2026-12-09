import crypto from "node:crypto";
import { supabaseAdmin as db } from "../../config/supabase.js";
import { washerForUser } from "../../services/washer/washerWorkspaceService.js";

const bucket = "service-photos";
const validId = value => /^[0-9a-f-]{36}$/i.test(value || "");

async function assignedSchedule(userId, scheduleId) {
  if (!validId(scheduleId)) throw Object.assign(new Error("Invalid monthly wash ID."), { status: 400 });
  const washer = await washerForUser(userId);
  const { data, error } = await db.from("monthly_wash_schedules")
    .select("id,booking_id,wash_number,scheduled_date,scheduled_start_time,status,assigned_washer_id")
    .eq("id", scheduleId).eq("assigned_washer_id", washer.id).maybeSingle();
  if (error) throw error;
  if (!data) throw Object.assign(new Error("This monthly wash is not assigned to your account."), { status: 404 });
  return data;
}

async function transition(req, res, { from, to, timestamp }, respond = true) {
  const visit = await assignedSchedule(req.user.id, req.params.scheduleId);
  if (visit.status !== from) return respond
    ? res.status(409).json({ message: `This step requires status ${from.replaceAll("_", " ")}. Refresh the visit and continue in order.` })
    : null;
  const now = new Date().toISOString();
  const values = { status: to, updated_at: now, ...(timestamp ? { [timestamp]: now } : {}) };
  if (to === "completed") values.completed_at = now;
  const { data, error } = await db.from("monthly_wash_schedules").update(values)
    .eq("id", visit.id).eq("assigned_washer_id", visit.assigned_washer_id).eq("status", from)
    .select("id,status,booking_id,wash_number,scheduled_date").maybeSingle();
  if (error) throw error;
  if (!data) return respond
    ? res.status(409).json({ message: "This monthly wash changed in another request. Refresh and continue." })
    : null;
  const result = { success: true, visit: data };
  return respond ? res.json(result) : result;
}

export async function acceptMonthlyWash(req, res, next) {
  try { return await transition(req, res, { from: "assigned", to: "accepted", timestamp: "washer_accepted_at" }); }
  catch (error) { return next(error); }
}

export async function declineMonthlyWash(req, res, next) {
  try {
    const visit = await assignedSchedule(req.user.id, req.params.scheduleId);
    if (visit.status !== "assigned") return res.status(409).json({ message: "This monthly wash request can no longer be declined." });
    const { data, error } = await db.from("monthly_wash_schedules")
      .update({ status: "pending_assignment", assigned_washer_id: null, assigned_at: null, updated_at: new Date().toISOString() })
      .eq("id", visit.id).eq("assigned_washer_id", visit.assigned_washer_id).eq("status", "assigned")
      .select("id,status,booking_id,wash_number,scheduled_date").maybeSingle();
    if (error) throw error;
    if (!data) return res.status(409).json({ message: "This monthly wash was updated by another operator. Refresh and try again." });
    return res.json({ success: true, visit: data });
  } catch (error) { return next(error); }
}

export async function startMonthlyWashJourney(req, res, next) {
  try { return await transition(req, res, { from: "accepted", to: "washer_on_the_way" }); }
  catch (error) { return next(error); }
}

export async function arriveAtMonthlyWash(req, res, next) {
  try { return await transition(req, res, { from: "washer_on_the_way", to: "arrived", timestamp: "washer_arrived_at" }); }
  catch (error) { return next(error); }
}

export async function startMonthlyWashService(req, res, next) {
  try {
    const visit = await assignedSchedule(req.user.id, req.params.scheduleId);
    if (visit.status !== "arrived") return res.status(409).json({ message: "Mark arrival before starting the wash." });
    const { count, error } = await db.from("monthly_wash_service_photos").select("id", { count: "exact", head: true }).eq("schedule_id", visit.id).eq("photo_type", "before");
    if (error) throw error;
    if (!count) return res.status(409).json({ message: "Upload at least one before-service photo before starting the wash." });
    return await transition(req, res, { from: "arrived", to: "service_started", timestamp: "service_started_at" });
  } catch (error) { return next(error); }
}

export async function markMonthlyWashingComplete(req, res, next) {
  try { return await transition(req, res, { from: "service_started", to: "washing_complete", timestamp: "washing_completed_at" }); }
  catch (error) { return next(error); }
}

export async function completeMonthlyWashWorkflow(req, res, next) {
  try {
    const visit = await assignedSchedule(req.user.id, req.params.scheduleId);
    if (visit.status !== "washing_complete") return res.status(409).json({ message: "Finish washing and upload after-service photos before completing this visit." });
    const scheduledInstant = Date.parse(`${visit.scheduled_date}T${visit.scheduled_start_time}+05:30`);
    if (!Number.isFinite(scheduledInstant) || scheduledInstant > Date.now()) return res.status(409).json({ message: "This monthly wash can be marked complete after its scheduled time." });
    const { count, error } = await db.from("monthly_wash_service_photos").select("id", { count: "exact", head: true }).eq("schedule_id", visit.id).eq("photo_type", "after");
    if (error) throw error;
    if (!count) return res.status(409).json({ message: "Upload at least one after-service photo before marking this visit complete." });
    const result = await transition(req, res, { from: "washing_complete", to: "completed" }, false);
    if (!result) return res.status(409).json({ message: "This monthly wash changed in another request. Refresh and continue." });
    try {
      const { data: booking, error: bookingError } = await db.from("bookings").select("customer_id,booking_number").eq("id", visit.booking_id).maybeSingle();
      if (bookingError) throw bookingError;
      if (booking) {
        const { error: notificationError } = await db.from("customer_notifications").insert({
          customer_id: booking.customer_id, booking_id: visit.booking_id, booking_number: booking.booking_number,
          event_type: "monthly_wash_completed", title: "Monthly wash completed",
          message: `Monthly wash ${visit.wash_number} scheduled for ${visit.scheduled_date} has been completed.`,
        });
        if (notificationError) throw notificationError;
      }
    } catch (notificationError) {
      console.error("Monthly wash completed but customer notification failed:", notificationError.code || notificationError.name || "Error");
    }
    return res.json(result);
  } catch (error) { return next(error); }
}

export async function uploadMonthlyWashPhotos(req, res, next) {
  const uploadedPaths = [];
  const insertedIds = [];
  try {
    const { scheduleId } = req.params;
    const { type } = req.body || {};
    if (!validId(scheduleId)) return res.status(400).json({ message: "Invalid monthly wash ID." });
    if (!["before", "after"].includes(type)) return res.status(400).json({ message: "Photo type must be before or after." });
    if (!req.files?.length) return res.status(400).json({ message: "Choose at least one service photo." });
    const visit = await assignedSchedule(req.user.id, scheduleId);
    const allowed = type === "before" ? visit.status === "arrived" : visit.status === "washing_complete";
    if (!allowed) return res.status(409).json({ message: type === "before" ? "Before photos can only be uploaded after arrival and before washing starts." : "After photos can only be uploaded after washing is marked complete." });
    const { count, error: countError } = await db.from("monthly_wash_service_photos").select("id", { count: "exact", head: true }).eq("schedule_id", scheduleId).eq("photo_type", type);
    if (countError) throw countError;
    if ((count || 0) + req.files.length > 5) return res.status(400).json({ message: "A maximum of five before and five after photos is allowed per visit." });
    const photos = [];
    for (const file of req.files) {
      const extension = file.mimetype === "image/png" ? "png" : file.mimetype === "image/webp" ? "webp" : "jpg";
      const path = `monthly/${scheduleId}/${type}/${Date.now()}-${crypto.randomUUID()}.${extension}`;
      const { error: storageError } = await db.storage.from(bucket).upload(path, file.buffer, { contentType: file.mimetype, upsert: false });
      if (storageError) throw storageError;
      uploadedPaths.push(path);
      const { data, error } = await db.from("monthly_wash_service_photos").insert({ schedule_id: scheduleId, photo_type: type, photo_url: path, uploaded_by: req.user.id }).select("id,schedule_id,photo_type,photo_url,created_at").single();
      if (error) throw error;
      insertedIds.push(data.id);
      photos.push(data);
    }
    return res.json({ success: true, photos });
  } catch (error) {
    if (insertedIds.length) await db.from("monthly_wash_service_photos").delete().in("id", insertedIds);
    if (uploadedPaths.length) await db.storage.from(bucket).remove(uploadedPaths);
    return next(error);
  }
}
