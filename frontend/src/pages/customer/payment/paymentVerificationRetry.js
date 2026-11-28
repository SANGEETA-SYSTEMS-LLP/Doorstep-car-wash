// Provider capture and webhook delivery are asynchronous. Re-send only the
// same signed proof for a bounded window; this can never create a second order.
const retryDelays = [500, 1000, 2000, 3000, 5000, 8000];

/** Retry the same signed capture proof after a transient verification failure. */
export async function retryPaymentVerification(verify, payload, wait = delay => new Promise(resolve => setTimeout(resolve, delay))) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await verify(payload);
    } catch (error) {
      // This operation is idempotent for the same Razorpay order/payment IDs.
      // Do not create another checkout after Razorpay has already captured funds.
      const transient = !error.status || [408, 425, 429, 502, 503, 504].includes(error.status);
      if (!transient || attempt >= retryDelays.length) throw error;
      await wait(retryDelays[attempt]);
    }
  }
}
