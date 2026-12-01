import { supabaseAdmin as db } from "../../config/supabase.js";
import { fields, failure, monthlyTiers, oneTimeTiers, withCanonicalOneTimePrice } from "./packageCatalog.js";

export async function ensureOneTimeWashPackages(req, res, next) {
  try {
    const vehicleId = req.body?.vehicleId;
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuid.test(vehicleId || "")) throw failure("Select a vehicle before loading wash prices.");
    const { data: customer, error: customerError } = await db.from("customers").select("id").eq("user_id", req.user.id).maybeSingle();
    if (customerError) throw customerError;
    if (!customer) throw failure("Your customer profile is unavailable.", 403);
    const { data: vehicle, error: vehicleError } = await db.from("vehicles").select("id,vehicle_type").eq("id", vehicleId).eq("customer_id", customer.id).eq("is_active", true).maybeSingle();
    if (vehicleError) throw vehicleError;
    if (!vehicle) throw failure("This vehicle is no longer available. Please select it again.", 404);

    const { data: catalog, error } = await db.from("service_packages").select(fields).eq("is_active", true).order("price", { ascending: true });
    if (error) throw error;
    const availableTiers = new Map();
    for (const pack of catalog || []) {
      const name = String(pack.name || "").trim().toLowerCase();
      if (monthlyTiers.some(tier => name.startsWith(tier.name.toLowerCase()))) continue;
      const canonical = withCanonicalOneTimePrice(pack);
      if (oneTimeTiers.some(tier => tier.name === canonical.name) && !availableTiers.has(canonical.name)) {
        availableTiers.set(canonical.name, canonical);
      }
    }
    const packages = oneTimeTiers
      .map(tier => availableTiers.get(tier.name))
      .filter(Boolean);
    res.json({ packages, vehicleType: vehicle.vehicle_type });
  } catch (error) { next(error); }
}

