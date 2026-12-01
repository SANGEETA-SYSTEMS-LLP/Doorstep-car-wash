-- Keep Supervisor signup intent consistent across current and legacy auth
-- triggers, and repair profiles created by older triggers as customers.
BEGIN;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  assigned_role public.user_role;
BEGIN
  assigned_role := CASE
    WHEN NEW.raw_user_meta_data ->> 'requested_role' = 'supervisor' THEN 'supervisor'
    ELSE 'customer'
  END::public.user_role;

  INSERT INTO public.profiles (id, full_name, phone, role)
  VALUES (
    NEW.id,
    coalesce(nullif(NEW.raw_user_meta_data ->> 'full_name', ''), split_part(NEW.email, '@', 1)),
    coalesce(nullif(NEW.raw_user_meta_data ->> 'phone', ''), ''),
    assigned_role
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.customers (user_id)
  SELECT NEW.id WHERE assigned_role = 'customer'
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  assigned_role public.user_role;
BEGIN
  assigned_role := CASE
    WHEN NEW.raw_user_meta_data ->> 'requested_role' = 'supervisor' THEN 'supervisor'
    WHEN NEW.raw_app_meta_data ->> 'role' IN (
      'customer', 'washer', 'supervisor', 'support', 'accountant', 'sub_admin', 'super_admin'
    ) THEN NEW.raw_app_meta_data ->> 'role'
    ELSE 'customer'
  END::public.user_role;

  INSERT INTO public.profiles (id, full_name, phone, role)
  VALUES (
    NEW.id,
    coalesce(nullif(NEW.raw_user_meta_data ->> 'full_name', ''), split_part(NEW.email, '@', 1)),
    coalesce(nullif(NEW.raw_user_meta_data ->> 'phone', ''), ''),
    assigned_role
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.customers (user_id)
  SELECT NEW.id WHERE assigned_role = 'customer'
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$function$;

-- Replace both known trigger names with one canonical trigger so an old
-- handle_new_user trigger cannot keep creating Customer profiles.
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP TRIGGER IF EXISTS create_profile_for_new_auth_user ON auth.users;
CREATE TRIGGER create_profile_for_new_auth_user
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

UPDATE public.profiles AS profile
SET role = 'supervisor'::public.user_role,
    updated_at = now()
FROM auth.users AS auth_user
WHERE auth_user.id = profile.id
  AND auth_user.raw_user_meta_data ->> 'requested_role' = 'supervisor'
  AND profile.role = 'customer'::public.user_role;

COMMIT;
