-- Saved-address reads are served through the authenticated backend API using
-- the Supabase service role. Browser roles remain governed by RLS and receive
-- no direct table access.
BEGIN;

GRANT SELECT ON TABLE public.customers TO service_role;
GRANT SELECT ON TABLE public.customer_addresses TO service_role;
GRANT SELECT ON TABLE public.vehicles TO service_role;

COMMIT;
