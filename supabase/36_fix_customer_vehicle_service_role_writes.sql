-- Customer vehicles are managed only through the authenticated server API.
-- Restore create/read/update access while keeping browser table access revoked.
BEGIN;

GRANT INSERT, SELECT, UPDATE ON TABLE public.vehicles TO service_role;

COMMIT;
