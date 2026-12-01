-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
SET check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.supervisor_add_washer(p_actor_id uuid, p_user_id uuid, p_radius numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor public.profiles%rowtype; target public.profiles%rowtype; w public.washers%rowtype;
BEGIN
 SELECT * INTO actor FROM public.profiles WHERE id=p_actor_id;
 IF NOT FOUND OR NOT actor.is_active OR actor.role::text NOT IN ('supervisor','sub_admin','super_admin') THEN RAISE EXCEPTION 'Supervisor permission required.'; END IF;
 IF p_actor_id=p_user_id OR p_radius IS NULL OR p_radius<=0 OR p_radius>100 THEN RAISE EXCEPTION 'Invalid washer details.'; END IF;
 SELECT * INTO target FROM public.profiles WHERE id=p_user_id FOR UPDATE;
 IF NOT FOUND OR NOT target.is_active THEN RAISE EXCEPTION 'Active registered account not found.'; END IF;
 IF target.role::text NOT IN ('customer','washer') THEN RAISE EXCEPTION 'This account has another staff role.'; END IF;
 IF target.role::text='customer' AND NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_user_id AND raw_user_meta_data->>'requested_role'='washer') THEN RAISE EXCEPTION 'The person must register using Washer sign up first.'; END IF;
 SELECT * INTO w FROM public.washers WHERE user_id=p_user_id FOR UPDATE;
 IF FOUND THEN
   IF w.supervisor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'Washer already belongs to another supervisor. Contact an administrator.'; END IF;
   RETURN to_jsonb(w);
 END IF;
 INSERT INTO public.washers(user_id,supervisor_id,service_radius_km,status,is_active,is_verified)
 VALUES(p_user_id,p_actor_id,p_radius,'offline',true,false) RETURNING * INTO w;
 UPDATE public.profiles SET role='washer' WHERE id=p_user_id;
 RETURN to_jsonb(w);
END $function$
;
CREATE OR REPLACE FUNCTION public.accept_booking_assignment_for_user(p_assignment_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  w public.washers%rowtype;
  a public.booking_assignments%rowtype;
  b public.bookings%rowtype;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
     WHERE id = p_user_id AND role = 'washer' AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Active washer account required.' USING errcode = '42501';
  END IF;
  SELECT * INTO w FROM public.washers
   WHERE user_id = p_user_id AND is_active = true FOR UPDATE;
  IF NOT FOUND OR NOT w.is_verified THEN
    RAISE EXCEPTION 'Supervisor verification is required before accepting jobs.' USING errcode = '42501';
  END IF;
  IF w.status::text <> 'available' THEN
    RAISE EXCEPTION 'Go online before accepting a booking.' USING errcode = '40001';
  END IF;

  SELECT * INTO a FROM public.booking_assignments WHERE id = p_assignment_id;
  IF NOT FOUND OR a.washer_id IS DISTINCT FROM w.id THEN
    RAISE EXCEPTION 'Assignment not found.' USING errcode = '42501';
  END IF;
  IF a.status <> 'pending' OR a.expires_at <= now() THEN
    RAISE EXCEPTION 'Assignment is no longer available.' USING errcode = '40001';
  END IF;

  SELECT * INTO b FROM public.bookings WHERE id = a.booking_id FOR UPDATE;
  IF NOT FOUND OR NOT public.booking_washer_is_eligible(b.id, w.id) THEN
    RAISE EXCEPTION 'Booking is no longer eligible for this washer.' USING errcode = '40001';
  END IF;
  SELECT * INTO a FROM public.booking_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF a.status <> 'pending' OR a.expires_at <= now() THEN
    RAISE EXCEPTION 'Assignment is no longer available.' USING errcode = '40001';
  END IF;

  UPDATE public.bookings
     SET assigned_washer_id = w.id,
         status = 'washer_assigned',
         requires_supervisor = false,
         updated_at = now()
   WHERE id = b.id
   RETURNING * INTO b;
  UPDATE public.booking_assignments
     SET status = 'accepted', responded_at = now()
   WHERE id = a.id RETURNING * INTO a;
  UPDATE public.booking_assignments
     SET status = 'cancelled', responded_at = now(),
         rejection_reason = 'Another washer accepted this booking.'
   WHERE booking_id = b.id AND id <> a.id AND status = 'pending';
  UPDATE public.washers SET status = 'busy', updated_at = now() WHERE id = w.id;

  RETURN jsonb_build_object('booking', to_jsonb(b), 'assignment', to_jsonb(a));
END;
$function$
;
CREATE OR REPLACE FUNCTION public.accept_booking_assignment_for_washer(p_assignment_id uuid, p_washer_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE uid uuid;
BEGIN
  SELECT user_id INTO uid FROM public.washers WHERE id=p_washer_id AND is_active=true AND is_verified=true;
  IF uid IS NULL THEN RAISE EXCEPTION 'Active verified washer account required.' USING errcode='42501'; END IF;
  RETURN public.accept_booking_assignment_for_user(p_assignment_id,uid);
END;
$function$
;
CREATE OR REPLACE FUNCTION public.accept_booking_assignment(p_assignment_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING errcode = '28000';
  END IF;
  RETURN public.accept_booking_assignment_for_user(p_assignment_id, uid);
END;
$function$
;
SET check_function_bodies = on;
COMMIT;
