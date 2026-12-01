-- Restore backend API access to bookings and related extra charge requests.
-- Browser roles remain revoked; these grants are for the server-side service role.
BEGIN;

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE public.bookings TO service_role;
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE public.extra_charge_requests TO service_role;

COMMIT;
