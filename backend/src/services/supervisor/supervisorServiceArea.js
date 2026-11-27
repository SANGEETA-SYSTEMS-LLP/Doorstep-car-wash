import { supabaseAdmin as db } from "../../config/supabase.js";
import { calculateDistanceKm } from "../../utils/distance.js";

export const SUPERVISOR_SERVICE_RADIUS_KM = 7;

export function postalCodeFromAddress(value) {
  const source = value && typeof value === "object"
    ? [value.address, value.postalCode, value.postal_code].filter(Boolean).join(" ")
    : value;
  return String(source || "").match(/\b(\d{6})\b/)?.[1] || null;
}

export function samePostalCode(left, right) {
  const leftPin = postalCodeFromAddress(left);
  const rightPin = postalCodeFromAddress(right);
  return Boolean(leftPin && rightPin && leftPin === rightPin);
}

export async function getSupervisorServiceArea(supervisorId) {
  const { data, error } = await db.from("supervisor_service_areas")
    .select("supervisor_id,address,latitude,longitude,updated_at")
    .eq("supervisor_id", supervisorId)
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

export function isWithinSupervisorArea(point, area) {
  const bookingPin = postalCodeFromAddress(point?.service_address || point?.address);
  const supervisorPin = postalCodeFromAddress(area?.address);
  if (bookingPin && supervisorPin) return bookingPin === supervisorPin;
  if (!area || point?.latitude == null || point?.longitude == null) return false;
  const distance = calculateDistanceKm(area.latitude, area.longitude, point.latitude, point.longitude);
  return distance != null && distance <= SUPERVISOR_SERVICE_RADIUS_KM;
}

// A washer may be based outside the supervisor's 7 km pin radius while still
// being able to serve bookings inside the supervisor's area. Link eligibility
// therefore uses the intersection of the two service ranges; each individual
// booking is still checked against the washer's actual radius before dispatch.
export function washerCanServeSupervisorArea(point, serviceRadiusKm, area, washerAddress) {
  const washerPin = postalCodeFromAddress(washerAddress || point?.address);
  const supervisorPin = postalCodeFromAddress(area?.address);
  if (washerPin && supervisorPin) return washerPin === supervisorPin;
  if (!area || point?.latitude == null || point?.longitude == null) return false;
  const distance = calculateDistanceKm(area.latitude, area.longitude, point.latitude, point.longitude);
  const configuredRadius = Number(serviceRadiusKm);
  const washerRadius = Number.isFinite(configuredRadius) && configuredRadius > 0
    ? Math.min(Math.max(configuredRadius, 5), SUPERVISOR_SERVICE_RADIUS_KM)
    : 5;
  return distance != null && distance <= SUPERVISOR_SERVICE_RADIUS_KM + washerRadius;
}

export function boundQueryToSupervisorArea(query, area, latitudeColumn = "latitude", longitudeColumn = "longitude") {
  const lat = Number(area.latitude);
  const lon = Number(area.longitude);
  const latDelta = SUPERVISOR_SERVICE_RADIUS_KM / 110.574;
  const cosLatitude = Math.max(Math.abs(Math.cos(lat * Math.PI / 180)), 0.01);
  const lonDelta = Math.min(180, SUPERVISOR_SERVICE_RADIUS_KM / (111.32 * cosLatitude));
  const bounds = `and(${latitudeColumn}.gte.${Math.max(-90, lat - latDelta)},${latitudeColumn}.lte.${Math.min(90, lat + latDelta)},${longitudeColumn}.gte.${Math.max(-180, lon - lonDelta)},${longitudeColumn}.lte.${Math.min(180, lon + lonDelta)})`;
  const pin = postalCodeFromAddress(area?.address);
  return query.or(pin ? `service_address.ilike.%${pin}%,${bounds}` : bounds);
}

export async function getSupervisorAreaBookingIds(area) {
  const ids = [];
  const lat = Number(area.latitude);
  const lon = Number(area.longitude);
  const latDelta = SUPERVISOR_SERVICE_RADIUS_KM / 110.574;
  const cosLatitude = Math.max(Math.abs(Math.cos(lat * Math.PI / 180)), 0.01);
  const lonDelta = Math.min(180, SUPERVISOR_SERVICE_RADIUS_KM / (111.32 * cosLatitude));
  const pin = postalCodeFromAddress(area?.address);
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.from("bookings").select("id,latitude,longitude,service_address")
      .or(pin ? `and(latitude.gte.${Math.max(-90, lat - latDelta)},latitude.lte.${Math.min(90, lat + latDelta)},longitude.gte.${Math.max(-180, lon - lonDelta)},longitude.lte.${Math.min(180, lon + lonDelta)}),service_address.ilike.%${pin}%` : `and(latitude.gte.${Math.max(-90, lat - latDelta)},latitude.lte.${Math.min(90, lat + latDelta)},longitude.gte.${Math.max(-180, lon - lonDelta)},longitude.lte.${Math.min(180, lon + lonDelta)})`)
      .range(offset, offset + 999);
    if (error) throw error;
    ids.push(...(data || []).filter(booking => isWithinSupervisorArea(booking, area)).map(booking => booking.id));
    if (!data || data.length < 1000) return ids;
  }
}

export async function requireSupervisorServiceArea(req, res, next) {
  if (req.profile?.role !== "supervisor") return next();
  try {
    const area = await getSupervisorServiceArea(req.user.id);
    if (!area) return res.status(428).json({
      code: "SUPERVISOR_AREA_REQUIRED",
      message: "Save your supervisor service address and map location before opening operations.",
    });
    req.supervisorArea = area;
    return next();
  } catch (error) {
    return next(error);
  }
}
