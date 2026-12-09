-- Customer notification endpoints run through the trusted backend service role.
-- Keep browser access governed by RLS; only the backend can mark read_at.
BEGIN;

GRANT SELECT, UPDATE (read_at)
  ON TABLE public.customer_notifications
  TO service_role;

-- The notification endpoints first resolve the signed-in user to a customer.
GRANT SELECT ON TABLE public.customers TO service_role;

COMMIT;
