-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
SET check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.supervisor_assign_washer(p_booking_id uuid, p_washer_id uuid, p_supervisor_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET lock_timeout TO '5s'
 SET statement_timeout TO '20s'
AS $function$
    DECLARE a public.booking_assignments%rowtype; n integer;
    BEGIN
      IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_supervisor_id AND role='supervisor' AND is_active=true) THEN
        RAISE EXCEPTION 'Active supervisor account required.' USING errcode='42501'; END IF;
      IF NOT EXISTS(SELECT 1 FROM public.washers WHERE id=p_washer_id AND supervisor_id=p_supervisor_id) THEN
        RAISE EXCEPTION 'Washer is not linked to this supervisor.' USING errcode='42501'; END IF;
      PERFORM 1 FROM public.washers WHERE id=p_washer_id AND supervisor_id=p_supervisor_id FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Washer is not linked to this supervisor.' USING errcode='42501'; END IF;
      PERFORM 1 FROM public.bookings WHERE id=p_booking_id FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found.' USING errcode='P0002'; END IF;
      IF NOT public.booking_washer_is_eligible(p_booking_id,p_washer_id) THEN
        RAISE EXCEPTION 'Washer is no longer eligible for this booking.' USING errcode='40001'; END IF;
      IF EXISTS(SELECT 1 FROM public.booking_assignments WHERE booking_id=p_booking_id AND status='pending' AND expires_at>now()) THEN
        RAISE EXCEPTION 'An offer is already waiting for washer acceptance.' USING errcode='40001'; END IF;
      SELECT coalesce(max(attempt_number),0)+1 INTO n FROM public.booking_assignments WHERE booking_id=p_booking_id;
      UPDATE public.booking_assignments SET status='expired',responded_at=now() WHERE booking_id=p_booking_id AND status='pending';
      SELECT * INTO a FROM public.booking_assignments WHERE booking_id=p_booking_id AND washer_id=p_washer_id FOR UPDATE;
      IF FOUND THEN
        UPDATE public.booking_assignments SET status='pending',offered_at=now(),expires_at=now()+interval '5 minutes',
          responded_at=NULL,rejection_reason=NULL,attempt_number=n WHERE id=a.id RETURNING * INTO a;
      ELSE
        INSERT INTO public.booking_assignments(id,booking_id,washer_id,status,offered_at,expires_at,attempt_number)
        VALUES(gen_random_uuid(),p_booking_id,p_washer_id,'pending',now(),now()+interval '5 minutes',n) RETURNING * INTO a;
      END IF;
      UPDATE public.bookings SET status='finding_washer',requires_supervisor=false,updated_at=now() WHERE id=p_booking_id;
      RETURN to_jsonb(a);
    END; $function$
;
CREATE OR REPLACE FUNCTION public.release_washer_after_service_validation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.assigned_washer_id IS NULL
     OR NEW.service_validated_at IS NULL
     OR NEW.status::text NOT IN ('service_completed', 'customer_confirmed', 'payment_completed', 'closed', 'completed') THEN
    RETURN NEW;
  END IF;

  UPDATE public.washers w
     SET jobs_completed = coalesce(w.jobs_completed, 0)
           + CASE WHEN OLD.service_validated_at IS NULL THEN 1 ELSE 0 END,
         status = CASE
           WHEN w.status::text = 'busy' AND NOT EXISTS (
             SELECT 1
               FROM public.bookings b
              WHERE b.assigned_washer_id = w.id
                AND b.id <> NEW.id
                AND (
                  b.status::text IN ('washer_assigned', 'washer_on_the_way', 'washer_arrived', 'otp_verified', 'service_started')
                  OR (b.status::text = 'service_completed' AND b.service_validated_at IS NULL)
                  OR (b.status::text = 'payment_completed' AND b.service_validated_at IS NULL
                      AND EXISTS (SELECT 1 FROM public.booking_assignments a WHERE a.booking_id = b.id AND a.status = 'accepted'))
                )
           ) THEN 'available'
           ELSE w.status
         END,
         updated_at = now()
   WHERE w.id = NEW.assigned_washer_id;

  RETURN NEW;
END;
$function$
;
SET check_function_bodies = on;
SET check_function_bodies = on;
COMMIT;
