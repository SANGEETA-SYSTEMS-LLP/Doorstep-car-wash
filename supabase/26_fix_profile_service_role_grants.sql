-- Restore the least-privilege access required by the backend profile API.
-- Apply to an existing project after the canonical schema has been installed.
BEGIN;

GRANT SELECT, UPDATE ON TABLE public.profiles TO service_role;

COMMIT;
