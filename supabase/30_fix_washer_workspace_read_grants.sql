-- Restore the server-side reads used by the washer dashboard and earnings card.
-- Browser roles remain without direct access to these operational tables.
BEGIN;

GRANT SELECT ON TABLE public.booking_assignments TO service_role;
GRANT SELECT ON TABLE public.bookings TO service_role;
GRANT SELECT ON TABLE public.customer_addresses TO service_role;
GRANT SELECT ON TABLE public.customers TO service_role;
GRANT SELECT ON TABLE public.payments TO service_role;
GRANT SELECT ON TABLE public.service_packages TO service_role;
GRANT SELECT ON TABLE public.vehicles TO service_role;
GRANT SELECT ON TABLE public.washer_earnings TO service_role;

COMMIT;
