import { test } from "node:test";
import assert from "node:assert/strict";
import { retryPaymentVerification } from "../src/pages/customer/payment/paymentVerificationRetry.js";

test("payment verification retries the same capture proof after a transient failure", async () => {
  const payload = { razorpay_order_id: "order_test123456", razorpay_payment_id: "pay_test123456", razorpay_signature: "signed" };
  const calls = [];
  const waits = [];
  const result = await retryPaymentVerification(async proof => {
    calls.push(proof);
    if (calls.length === 1) throw Object.assign(new Error("Temporary backend error"), { status: 502 });
    return { success: true };
  }, payload, async delay => waits.push(delay));

  assert.deepEqual(result, { success: true });
  assert.deepEqual(calls, [payload, payload]);
  assert.deepEqual(waits, [500]);
});

test("payment verification continues polling while the provider is finalizing capture", async () => {
  const payload = { razorpay_order_id: "order_test123456", razorpay_payment_id: "pay_test123456", razorpay_signature: "signed" };
  const calls = [];
  const waits = [];
  const result = await retryPaymentVerification(async proof => {
    calls.push(proof);
    if (calls.length < 6) throw Object.assign(new Error("Payment authorization is still processing."), { status: 503 });
    return { success: true, paymentStatus: "paid" };
  }, payload, async delay => waits.push(delay));

  assert.equal(result.paymentStatus, "paid");
  assert.equal(calls.length, 6);
  assert.ok(calls.every(proof => proof === payload));
  assert.deepEqual(waits, [500, 1000, 2000, 3000, 5000]);
});

test("payment verification does not retry rejected payment proofs", async () => {
  let calls = 0;
  await assert.rejects(
    retryPaymentVerification(async () => {
      calls += 1;
      throw Object.assign(new Error("Invalid payment signature."), { status: 400 });
    }, {}, async () => {}),
    /Invalid payment signature/,
  );
  assert.equal(calls, 1);
});
