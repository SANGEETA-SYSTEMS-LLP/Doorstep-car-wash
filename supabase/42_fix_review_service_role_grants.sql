-- Customer reviews are created and read through the authenticated server API.
-- Browser roles remain without direct table access.
BEGIN;

GRANT INSERT, SELECT ON TABLE public.reviews TO service_role;

COMMIT;
