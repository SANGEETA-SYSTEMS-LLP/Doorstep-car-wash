-- The payment-order controller attaches a Razorpay order and manages its
-- short-lived reservation using these three columns only.
BEGIN;

-- Keep the grant column-scoped: the service role must not alter payment
-- amounts, ownership, provider payment IDs, or other financial fields.
GRANT INSERT ON TABLE public.payments TO service_role;
GRANT UPDATE (provider_order_id, status, updated_at)
  ON TABLE public.payments TO service_role;

COMMIT;
