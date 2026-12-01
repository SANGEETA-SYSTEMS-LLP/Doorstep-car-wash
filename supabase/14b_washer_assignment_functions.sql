-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
SET check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.reject_booking_assignment(p_assignment_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_booking_id UUID;
BEGIN

    -- Verify assignment belongs to current washer
    SELECT ba.booking_id
    INTO v_booking_id

    FROM public.booking_assignments ba

    JOIN public.washers w
        ON w.id = ba.washer_id

    WHERE ba.id = p_assignment_id
      AND w.user_id = auth.uid()
      AND ba.status = 'pending';


    IF v_booking_id IS NULL THEN
        RAISE EXCEPTION
            'Pending assignment not found or not authorized';
    END IF;


    UPDATE public.booking_assignments
    SET
        status = 'rejected',
        rejection_reason = p_reason,
        responded_at = NOW()
    WHERE id = p_assignment_id;


    RETURN v_booking_id;

END;
$function$
;
CREATE OR REPLACE FUNCTION public.booking_washer_is_eligible(p_booking_id uuid, p_washer_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  b record;
  w record;
  loc record;
  pkg record;
  booking_pin text;
  washer_pin text;
  supervisor_pin text;
  conflict boolean;
BEGIN
  SELECT id, status, assigned_washer_id, package_id, scheduled_date, scheduled_start_time,
         latitude, longitude, service_address
    INTO b FROM public.bookings WHERE id = p_booking_id;
  IF NOT FOUND OR b.assigned_washer_id IS NOT NULL OR b.status::text NOT IN
     ('pending', 'confirmed', 'finding_washer', 'support_escalated', 'payment_completed')
     OR b.scheduled_date IS NULL OR b.scheduled_start_time IS NULL
     OR b.latitude IS NULL OR b.longitude IS NULL THEN
    RETURN false;
  END IF;

  booking_pin := substring(coalesce(b.service_address, '') from '([0-9]{6})');

  SELECT id, status, is_active, is_verified, current_address, supervisor_id, service_radius_km
    INTO w FROM public.washers WHERE id = p_washer_id;
  IF NOT FOUND OR w.is_active IS DISTINCT FROM true OR w.is_verified IS DISTINCT FROM true
     OR w.status::text <> 'available' OR w.supervisor_id IS NULL THEN
    RETURN false;
  END IF;
  washer_pin := substring(coalesce(w.current_address, '') from '([0-9]{6})');

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
     WHERE p.id = w.supervisor_id AND p.role::text = 'supervisor' AND p.is_active IS TRUE
  ) THEN
    RETURN false;
  END IF;

  SELECT substring(coalesce(a.address, '') from '([0-9]{6})')
    INTO supervisor_pin
    FROM public.supervisor_service_areas a
   WHERE a.supervisor_id = w.supervisor_id;

  IF booking_pin IS NULL OR washer_pin IS NULL OR supervisor_pin IS NULL
     OR booking_pin <> washer_pin OR booking_pin <> supervisor_pin THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.washer_payout_accounts p
     WHERE p.washer_id = p_washer_id AND p.account_label IS NOT NULL
       AND (p.destination_encrypted IS NOT NULL OR p.fund_account_id IS NOT NULL)
  ) THEN
    RETURN false;
  END IF;

  SELECT latitude, longitude, service_latitude, service_longitude, updated_at
    INTO loc FROM public.washer_locations WHERE washer_id = p_washer_id;
  IF NOT FOUND OR loc.updated_at IS NULL OR loc.latitude IS NULL OR loc.longitude IS NULL
     OR loc.latitude NOT BETWEEN -90 AND 90 OR loc.longitude NOT BETWEEN -180 AND 180
     OR loc.updated_at < now() - interval '15 minutes' THEN
    RETURN false;
  END IF;

  -- PIN equality defines service eligibility; keep a haversine sanity check
  -- for malformed/missing saved map coordinates without applying a distance cap.
  IF coalesce(loc.service_latitude, loc.latitude) NOT BETWEEN -90 AND 90
     OR coalesce(loc.service_longitude, loc.longitude) NOT BETWEEN -180 AND 180 THEN
    RETURN false;
  END IF;

  SELECT duration_minutes INTO pkg FROM public.service_packages WHERE id = b.package_id;

  SELECT EXISTS (
    SELECT 1
      FROM public.bookings x
      LEFT JOIN public.service_packages xp ON xp.id = x.package_id
     WHERE x.assigned_washer_id = p_washer_id AND x.id <> p_booking_id
       AND (
         x.status::text IN ('washer_assigned', 'washer_on_the_way', 'washer_arrived', 'otp_verified', 'service_started')
         OR (x.status::text = 'service_completed' AND x.service_validated_at IS NULL)
         OR (x.status::text = 'payment_completed' AND x.service_validated_at IS NULL
             AND EXISTS (SELECT 1 FROM public.booking_assignments a WHERE a.booking_id = x.id AND a.status = 'accepted'))
       )
       AND (b.scheduled_date + b.scheduled_start_time) <
           (x.scheduled_date + x.scheduled_start_time + make_interval(mins => coalesce(xp.duration_minutes, 60) + 30))
       AND (x.scheduled_date + x.scheduled_start_time) <
           (b.scheduled_date + b.scheduled_start_time + make_interval(mins => coalesce(pkg.duration_minutes, 60) + 30))
  ) INTO conflict;
  RETURN NOT conflict;
END;
$function$
;
SET check_function_bodies = on;
COMMIT;
