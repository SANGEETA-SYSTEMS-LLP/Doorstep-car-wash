import { supabaseAdmin as db } from "../../config/supabase.js";
import { fields, failure, normalizeVehicleType, vehicleTypeCandidates, monthlyTiers } from "./packageCatalog.js";

function categoryForVehicle(vehicleType) {
  const normalized = normalizeVehicleType(vehicleType);
  if (normalized.includes("luxury") || normalized.includes("large")) return "luxury";
  if (normalized.includes("hatch") || normalized === "compact") return "hatchback";
  if (normalized.includes("sedan")) return "sedan";
  if (["suv", "muv", "mpv", "crossover"].some(value => normalized.includes(value))) return "suv";
  return normalized;
}

export async function ensureMonthlyWashPackages(req, res, next) {
  try {
    const vehicleId = req.body?.vehicleId;
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuid.test(vehicleId || "")) throw failure("Select a vehicle before loading monthly plans.");
    const { data: customer, error: customerError } = await db.from("customers").select("id").eq("user_id", req.user.id).maybeSingle();
    if (customerError) throw customerError;
    if (!customer) throw failure("Your customer profile is unavailable.", 403);
    const { data: vehicle, error: vehicleError } = await db.from("vehicles").select("id,vehicle_type").eq("id", vehicleId).eq("customer_id", customer.id).eq("is_active", true).maybeSingle();
    if (vehicleError) throw vehicleError;
    if (!vehicle) throw failure("This vehicle is no longer available. Please select it again.", 404);

    const category = categoryForVehicle(vehicle.vehicle_type);
    const candidates = vehicleTypeCandidates(category).map(normalizeVehicleType);
    const { data: catalog, error } = await db.from("service_packages").select(fields)
      .eq("is_active", true).not("plan_washes", "is", null).order("plan_washes", { ascending: true });
    if (error) throw error;
    const packages = (catalog || []).filter(pack => {
      const name = normalizeVehicleType(pack.name || "");
      const packCategory = normalizeVehicleType(pack.vehicle_type || "");
      return monthlyTiers.some(tier => name.startsWith(normalizeVehicleType(tier.name)))
        && candidates.includes(packCategory);
    });
    if (!packages.length) throw failure(`Monthly plans are not configured for ${vehicle.vehicle_type}. Run the monthly package catalog migration and try again.`, 503);
    return res.json({ packages, vehicleType: vehicle.vehicle_type });
  } catch (error) { next(error); }
}
