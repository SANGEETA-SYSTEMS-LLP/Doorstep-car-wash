-- The supervisor completed-jobs feed reads the IDs assigned to the supervisor.
-- Keep this server-only; do not grant table access to anon/authenticated roles.
BEGIN;

GRANT SELECT ON TABLE public.washers TO service_role;

COMMIT;
