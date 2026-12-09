import { createHash } from "node:crypto";
import { supabaseAdmin as db } from "../../config/supabase.js";
import { calculateOfferDiscount, customerOffers } from "../../services/customer/customerOfferService.js";
import { ensureMonthlyWashPackages } from "../packages/monthlyPackageProvisioningController.js";
import { monthlyTiers, normalizeVehicleType } from "../packages/packageCatalog.js";

const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const virtualMonthlyId = /^monthly-[a-f0-9]{32}$/i;

async function getCustomer(userId) {
  const { data, error } = await db.from("customers").select("id").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) throw bad("Your customer profile is unavailable.", 403);
  return data;
}

export async function listCustomerOffers(req, res, next) {
  try {
    const customer = await getCustomer(req.user.id);
    const { data: bookings, error } = await db.from("bookings")
      .select("promo_code")
      .eq("customer_id", customer.id)
      .not("promo_code", "is", null);
    if (error) throw error;
    const usedCodes = new Set((bookings || []).map(booking => String(booking.promo_code || "").trim().toUpperCase()));
    return res.json({ offers: customerOffers.filter(offer => !usedCodes.has(offer.code)) });
  } catch (error) {
    next(error);
  }
}

export async function validateCustomerOffer(req, res, next) {
  try {
    const { code, vehicleId, packageId, scheduledDate } = req.body || {};
    if (typeof code !== "string" || !code.trim() || !uuid.test(vehicleId || "") || (!uuid.test(packageId || "") && !virtualMonthlyId.test(packageId || ""))) {
      throw bad("Enter an offer code and choose a vehicle and monthly package first.");
    }
    const customer = await getCustomer(req.user.id);
    const vehicleResult = await db.from("vehicles").select("id,vehicle_type").eq("id", vehicleId).eq("customer_id", customer.id).eq("is_active", true).maybeSingle();
    if (vehicleResult.error) throw vehicleResult.error;
    if (!vehicleResult.data) throw bad("This vehicle is no longer available. Please choose it again.", 404);

    let selectedPackage;
    if (virtualMonthlyId.test(packageId)) {
      let packageResponse;
      await ensureMonthlyWashPackages({ body: { vehicleId }, user: req.user }, { json(value) { packageResponse = value; } }, error => { throw error; });
      selectedPackage = packageResponse?.packages?.find(item => item.id === packageId || monthlyTiers.some(tier =>
        item.plan_washes === tier.washes
          && packageId === `monthly-${createHash("sha256").update(`${item.service_id}:${normalizeVehicleType(item.vehicle_type)}:${tier.washes}`).digest("hex").slice(0, 32)}`
      ));
    } else {
      const packageResult = await db.from("service_packages").select("id,name,price,vehicle_type,is_active").eq("id", packageId).eq("is_active", true).maybeSingle();
      if (packageResult.error) throw packageResult.error;
      selectedPackage = packageResult.data;
    }
    if (!selectedPackage || !/monthly/i.test(selectedPackage.name || "")) {
      throw bad("Offers are available only on monthly service packages.");
    }

    const normalizedCode = code.trim().toUpperCase();
    const { data: priorUse, error: priorUseError } = await db.from("bookings")
      .select("id").eq("customer_id", customer.id).eq("promo_code", normalizedCode).limit(1).maybeSingle();
    if (priorUseError) throw priorUseError;
    if (priorUse) throw bad("You have already used this offer on a previous booking.", 409);

    let firstBooking = false;
    if (normalizedCode === "FIRSTWASH") {
      const { count, error } = await db.from("bookings").select("id", { count: "exact", head: true }).eq("customer_id", customer.id);
      if (error) throw error;
      firstBooking = (count || 0) === 0;
    }
    const applied = calculateOfferDiscount({ code: normalizedCode, servicePrice: Number(selectedPackage.price), packageName: selectedPackage.name, scheduledDate, firstBooking });
    const offer = customerOffers.find(item => item.code === applied.code);
    return res.json({ offer: { ...offer, discount_amount: applied.discountAmount } });
  } catch (error) { next(error); }
}
