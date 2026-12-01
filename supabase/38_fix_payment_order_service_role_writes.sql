-- The payment-order controller attaches a Razorpay order and manages its
-- short-lived reservation using these three columns only.
BEGIN;

GRANT UPDATE (provider_order_id, status, updated_at)
  ON TABLE public.payments TO service_role;

COMMIT;
