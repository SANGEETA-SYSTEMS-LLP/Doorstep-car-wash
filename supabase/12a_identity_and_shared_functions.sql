-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
SET check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_role public.user_role;
BEGIN

    -- -----------------------------------------------------
    -- SECURITY:
    -- Public signup may request the Supervisor workspace. Other privileged
    -- roles still come only from trusted server-controlled app metadata.
    -- -----------------------------------------------------

    v_role := CASE
      WHEN NEW.raw_user_meta_data ->> 'requested_role' = 'supervisor' THEN 'supervisor'
      ELSE 'customer'
    END::public.user_role;


    INSERT INTO public.profiles (
        id,
        full_name,
        phone,
        role
    )
    VALUES (
        NEW.id,
        COALESCE(
            NEW.raw_user_meta_data ->> 'full_name',
            ''
        ),
        NEW.raw_user_meta_data ->> 'phone',
        v_role
    )
    ON CONFLICT (id)
    DO NOTHING;


    INSERT INTO public.customers (user_id)
    SELECT NEW.id WHERE v_role = 'customer'
    ON CONFLICT (user_id)
    DO NOTHING;


    RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.current_profile_role()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT p.role::text FROM public.profiles p
 WHERE p.id = (SELECT auth.uid()) AND p.is_active = true LIMIT 1;
$function$
;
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
    WHEN new.raw_user_meta_data ->> 'requested_role' = 'supervisor'
      THEN 'supervisor'
    WHEN new.raw_app_meta_data ->> 'role' IN (
      'customer', 'washer', 'supervisor', 'support', 'accountant', 'sub_admin', 'super_admin'
    ) THEN new.raw_app_meta_data ->> 'role'
    ELSE 'customer'
  END::public.user_role;

  INSERT INTO public.profiles (id, full_name, phone, role)
  VALUES (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)),
    coalesce(nullif(new.raw_user_meta_data ->> 'phone', ''), ''),
    assigned_role
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.customers(user_id)
  SELECT id FROM public.profiles WHERE id = new.id AND role = 'customer'
  ON CONFLICT (user_id) DO NOTHING;

  RETURN new;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.current_customer_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select customer.id
  from public.customers as customer
  where customer.user_id = (select auth.uid())
  limit 1;
$function$
;
CREATE OR REPLACE FUNCTION public.set_support_ticket_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  new.updated_at = now();
  if new.status = 'resolved' and old.status is distinct from 'resolved' then
    new.resolved_at = now();
  elsif new.status <> 'resolved' then
    new.resolved_at = null;
  end if;
  return new;
end;
$function$
;
SET check_function_bodies = on;
COMMIT;
