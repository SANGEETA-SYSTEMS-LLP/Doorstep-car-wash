-- Cancellation/refund rows are only accessed by trusted backend functions and
-- service-role controllers. Keep browser roles denied and enable RLS as an
-- additional guard if table grants change later.
BEGIN;

ALTER TABLE public.booking_cancellations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.booking_cancellations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.booking_cancellations TO service_role;

COMMIT;
