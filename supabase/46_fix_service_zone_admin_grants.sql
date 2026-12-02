-- The admin API uses the Supabase service role to create and update service zones.
GRANT INSERT, SELECT, UPDATE ON TABLE public.service_zones TO service_role;
