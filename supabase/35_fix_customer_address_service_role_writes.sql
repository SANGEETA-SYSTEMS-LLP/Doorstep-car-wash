-- Customer addresses are written only through the authenticated server API.
-- Restore its CRUD access while leaving anon/authenticated table access revoked.
BEGIN;

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE public.customer_addresses TO service_role;

COMMIT;
