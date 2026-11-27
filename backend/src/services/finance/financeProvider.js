export function isProviderConfigured() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

export async function providerRequest(path, { method = "GET", body, idempotencyKey } = {}) {
  const key = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!isProviderConfigured()) throw Object.assign(new Error("Payment provider credentials are not configured."), { status: 503 });
  const response = await fetch("https://api.razorpay.com/v1/" + path, {
    method, signal: AbortSignal.timeout(20000),
    headers: { Authorization: "Basic " + Buffer.from(key + ":" + secret).toString("base64"), "Content-Type": "application/json", ...(idempotencyKey ? { "X-Refund-Idempotency": idempotencyKey } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error("Refund provider request was not confirmed. Reconcile or retry this same refund operation."), { status: 502 });
  return result;
}
export async function executeOperation(operation) {
  if (operation.kind !== "refund") throw Object.assign(new Error("Only customer refunds can be processed by the payment provider."), { status: 410 });
  if (operation.provider_id) return providerRequest("refunds/" + encodeURIComponent(operation.provider_id));
  const { payment_id, ...body } = operation.provider_request;
  return providerRequest("payments/" + encodeURIComponent(payment_id) + "/refund", { method: "POST", body, idempotencyKey: operation.id });
}
export function validateProviderOperation(operation, result) {
  if (operation.kind !== "refund" || !result?.id || result.amount !== Number(operation.amount_paise) || result.currency !== "INR" || result.payment_id !== operation.provider_request.payment_id) throw new Error("Provider operation does not match the reserved refund.");
}
