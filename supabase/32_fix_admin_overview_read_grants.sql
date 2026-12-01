-- The admin overview counts these records through the server-side API.
-- Browser roles remain without direct access to platform configuration tables.
BEGIN;

GRANT SELECT ON TABLE public.societies TO service_role;
GRANT SELECT ON TABLE public.service_zones TO service_role;
GRANT SELECT ON TABLE public.services TO service_role;

COMMIT;
