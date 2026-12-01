-- Washer signup reconciliation creates/updates the private washer workspace
-- and stores the signup service location through the server-only API.
-- Browser roles remain without direct table access.
BEGIN;

GRANT INSERT, SELECT, UPDATE ON TABLE public.washer_locations TO service_role;
GRANT INSERT, SELECT, UPDATE ON TABLE public.washers TO service_role;

COMMIT;
