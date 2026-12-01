-- Give washers five minutes to see and respond to a supervisor's offer.
BEGIN;

-- Keep already sent live offers visible long enough for a washer to respond.
UPDATE public.booking_assignments assignment
   SET expires_at = now() + interval '5 minutes'
  FROM public.bookings booking
 WHERE assignment.booking_id = booking.id
   AND assignment.status = 'pending'
   AND booking.assigned_washer_id IS NULL
   AND booking.status IN ('payment_completed', 'finding_washer')
   AND assignment.expires_at <= now() + interval '5 minutes';

-- Recover paid bookings stranded after an earlier two-minute offer expired.
UPDATE public.bookings booking
   SET status = 'payment_completed', requires_supervisor = true, updated_at = now()
 WHERE booking.assigned_washer_id IS NULL
   AND booking.status IN ('pending', 'finding_washer')
   AND EXISTS (
     SELECT 1 FROM public.payments payment
      WHERE payment.booking_id = booking.id
        AND payment.status = 'paid'
        AND payment.amount >= booking.total_amount
   )
   AND NOT EXISTS (
     SELECT 1 FROM public.booking_assignments assignment
      WHERE assignment.booking_id = booking.id
        AND assignment.status = 'pending'
        AND assignment.expires_at > now()
   )
   AND NOT EXISTS (
     SELECT 1 FROM public.booking_assignments assignment
      WHERE assignment.booking_id = booking.id AND assignment.status = 'accepted'
   );

CREATE OR REPLACE FUNCTION public.supervisor_assign_washer(
  p_booking_id uuid,
  p_washer_id uuid,
  p_supervisor_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET lock_timeout TO '5s'
SET statement_timeout TO '20s'
AS $function$
DECLARE
  a public.booking_assignments%rowtype;
  n integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
     WHERE id = p_supervisor_id AND role = 'supervisor' AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Active supervisor account required.' USING errcode = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.washers
     WHERE id = p_washer_id AND supervisor_id = p_supervisor_id
  ) THEN
    RAISE EXCEPTION 'Washer is not linked to this supervisor.' USING errcode = '42501';
  END IF;
  PERFORM 1 FROM public.washers
   WHERE id = p_washer_id AND supervisor_id = p_supervisor_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Washer is not linked to this supervisor.' USING errcode = '42501';
  END IF;

  PERFORM 1 FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found.' USING errcode = 'P0002'; END IF;
  IF NOT public.booking_washer_is_eligible(p_booking_id, p_washer_id) THEN
    RAISE EXCEPTION 'Washer is no longer eligible for this booking.' USING errcode = '40001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.booking_assignments
     WHERE booking_id = p_booking_id AND status = 'pending' AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'An offer is already waiting for washer acceptance.' USING errcode = '40001';
  END IF;

  SELECT coalesce(max(attempt_number), 0) + 1 INTO n
    FROM public.booking_assignments WHERE booking_id = p_booking_id;
  UPDATE public.booking_assignments SET status = 'expired', responded_at = now()
   WHERE booking_id = p_booking_id AND status = 'pending';

  SELECT * INTO a FROM public.booking_assignments
   WHERE booking_id = p_booking_id AND washer_id = p_washer_id FOR UPDATE;
  IF FOUND THEN
    UPDATE public.booking_assignments
       SET status = 'pending', offered_at = now(), expires_at = now() + interval '5 minutes',
           responded_at = NULL, rejection_reason = NULL, attempt_number = n
     WHERE id = a.id RETURNING * INTO a;
  ELSE
    INSERT INTO public.booking_assignments(
      id, booking_id, washer_id, status, offered_at, expires_at, attempt_number
    ) VALUES (
      gen_random_uuid(), p_booking_id, p_washer_id, 'pending', now(), now() + interval '5 minutes', n
    ) RETURNING * INTO a;
  END IF;

  UPDATE public.bookings SET status = 'finding_washer', requires_supervisor = false, updated_at = now()
   WHERE id = p_booking_id;
  RETURN to_jsonb(a);
END;
$function$;

COMMIT;
