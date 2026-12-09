export const fields = "id,name,description,vehicle_type,price,duration_minutes,service_id,is_active,plan_washes";
export const failure = (message, status = 400) => Object.assign(new Error(message), { status });
export const normalizeVehicleType = value => value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
export function vehicleTypeCandidates(value) {
  const type = normalizeVehicleType(value);
  if (type.includes("luxury") || type.includes("large")) return ["luxury", "large suv", "luxury / large suv"];
  if (type.includes("hatch") || type === "compact") return ["hatchback", "hatch", "compact"];
  if (type.includes("sedan")) return ["sedan"];
  if (["suv", "muv", "mpv", "crossover"].some(token => type.includes(token))) return ["suv", "muv", "suv / muv", "mpv", "crossover"];
  return [value.trim()];
}
export const oneTimeTiers = [
  { name: "Essential Exterior Wash", aliases: ["basic car wash"], price: 100, description: "One exterior wash for one registered vehicle. GST at 18% is charged separately." },
  { name: "Plus Exterior Wash", aliases: ["interior cleaning"], price: 130, description: "One enhanced exterior wash for one registered vehicle. GST at 18% is charged separately." },
  { name: "Premium Exterior Wash", aliases: ["complete detailing"], price: 150, description: "One premium exterior wash for one registered vehicle. GST at 18% is charged separately." },
];
export function withCanonicalOneTimePrice(pack) {
  const name = String(pack?.name || "").trim().toLowerCase();
  const tier = oneTimeTiers.find(item => [item.name, ...(item.aliases || [])].some(alias => alias.toLowerCase() === name));
  return tier ? { ...pack, name: tier.name, description: tier.description, price: tier.price, vehicle_type: "all vehicles" } : pack;
}
export const monthlyPrices = {
  hatchback: [399, 699, 999],
  sedan: [449, 799, 1099],
  suv: [499, 899, 1299],
  muv: [499, 899, 1299],
  luxury: [599, 1099, 1499],
  "large suv": [599, 1099, 1499],
};
export const monthlyTiers = [
  { name: "Basic Monthly Plan", washes: 4 },
  { name: "Standard Monthly Plan", washes: 8 },
  { name: "Premium Monthly Plan", washes: 12 },
];

