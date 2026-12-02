-- The API uses the Supabase service role for support tickets and settlements.
-- Keep these grants aligned with the admin/support controllers.
GRANT INSERT, SELECT, UPDATE ON TABLE public.support_tickets TO service_role;
GRANT INSERT, SELECT, UPDATE ON TABLE public.washer_settlements TO service_role;
