-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
SET check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.reject_customer_service(p_booking_id uuid, p_user_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  b public.bookings%rowtype;
  v_dispute public.booking_service_disputes%rowtype;
  v_customer_id uuid;
  v_washer_user_id uuid;
  v_supervisor_id uuid;
BEGIN
  IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 1000 THEN
    RAISE EXCEPTION 'Tell us what went wrong (5 to 1000 characters).' USING errcode = '22023';
  END IF;
  SELECT id INTO v_customer_id FROM public.customers WHERE user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found.' USING errcode = 'P0002'; END IF;
  SELECT * INTO b FROM public.bookings
   WHERE id = p_booking_id AND customer_id = v_customer_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found.' USING errcode = 'P0002'; END IF;
  IF b.status::text = 'disputed' THEN
    SELECT * INTO v_dispute FROM public.booking_service_disputes
     WHERE booking_id = b.id AND status = 'open';
    IF FOUND THEN RETURN jsonb_build_object('booking', to_jsonb(b), 'dispute', to_jsonb(v_dispute)); END IF;
  END IF;
  IF b.status::text <> 'service_completed' OR b.service_validated_at IS NULL THEN
    RAISE EXCEPTION 'Only a validated service awaiting customer confirmation can be disputed.' USING errcode = '55000';
  END IF;

  INSERT INTO public.booking_service_disputes (booking_id, customer_id, reason)
  VALUES (b.id, v_customer_id, btrim(p_reason)) RETURNING * INTO v_dispute;
  UPDATE public.bookings SET status = 'disputed', customer_rejected_at = now(), updated_at = now()
   WHERE id = b.id RETURNING * INTO b;

  SELECT user_id, supervisor_id INTO v_washer_user_id, v_supervisor_id
    FROM public.washers WHERE id = b.assigned_washer_id;
  IF v_washer_user_id IS NOT NULL THEN
    INSERT INTO public.notifications(user_id,title,message,type,reference_id)
    VALUES (v_washer_user_id, 'Customer reported a service issue',
      'A customer has disputed the completed service. Payment credits are on hold while Admin reviews the report.',
      'service_dispute', b.id);
  END IF;
  IF v_supervisor_id IS NOT NULL THEN
    INSERT INTO public.notifications(user_id,title,message,type,reference_id)
    VALUES (v_supervisor_id, 'Service dispute needs review',
      'A customer has disputed a completed service assigned to your washer. Payment credits are on hold.',
      'service_dispute', b.id);
  END IF;
  INSERT INTO public.notifications(user_id,title,message,type,reference_id)
  SELECT id, 'Customer service dispute needs review',
    'A completed service has been disputed. Review the reason and service history in Admin → Service completions.',
    'service_dispute', b.id
  FROM public.profiles WHERE role IN ('super_admin','sub_admin') AND is_active = true;
  RETURN jsonb_build_object('booking', to_jsonb(b), 'dispute', to_jsonb(v_dispute));
END;
$function$
;
CREATE OR REPLACE FUNCTION public.resolve_booking_service_dispute(p_dispute_id uuid, p_actor_id uuid, p_resolution_note text, p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  d public.booking_service_disputes%rowtype;
  b public.bookings%rowtype;
BEGIN
  IF p_resolution_note IS NULL OR char_length(btrim(p_resolution_note)) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'Add an Admin resolution note (3 to 1000 characters).' USING errcode = '22023';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('release_for_confirmation','cancel_for_refund') THEN
    RAISE EXCEPTION 'Choose a valid dispute resolution.' USING errcode = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_actor_id
    AND role = 'super_admin' AND is_active = true) THEN
    RAISE EXCEPTION 'Primary Admin access is required to resolve a payment hold.' USING errcode = '42501';
  END IF;
  SELECT * INTO d FROM public.booking_service_disputes WHERE id = p_dispute_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Service dispute not found.' USING errcode = 'P0002'; END IF;
  SELECT * INTO b FROM public.bookings WHERE id = d.booking_id FOR UPDATE;
  IF d.status <> 'open' OR b.status::text <> 'disputed' THEN
    RAISE EXCEPTION 'This service dispute is no longer open.' USING errcode = '55000';
  END IF;
  UPDATE public.booking_service_disputes SET status = 'resolved', resolution_note = btrim(p_resolution_note),
    resolved_by = p_actor_id, resolved_at = now() WHERE id = d.id RETURNING * INTO d;
  UPDATE public.bookings SET
    status = CASE WHEN p_action = 'cancel_for_refund' THEN 'cancelled' ELSE 'service_completed' END,
    cancellation_reason = CASE WHEN p_action = 'cancel_for_refund' THEN 'Service dispute reviewed by Admin: ' || btrim(p_resolution_note) ELSE cancellation_reason END,
    updated_at = now()
   WHERE id = b.id RETURNING * INTO b;

  INSERT INTO public.notifications(user_id,title,message,type,reference_id)
  SELECT user_id, 'Service dispute reviewed',
    CASE WHEN p_action = 'cancel_for_refund'
      THEN 'Admin cancelled this booking after reviewing the service report. A refund can now be processed against the captured payment.'
      ELSE 'Admin reviewed the service report. Please review the service and confirm completion if it is resolved.' END,
    'service_dispute_resolved', b.id
  FROM public.customers WHERE id = d.customer_id;
  INSERT INTO public.notifications(user_id,title,message,type,reference_id)
  SELECT user_id, 'Service dispute reviewed',
    'Admin reviewed the customer report. Earnings remain blocked until the customer confirms completion.',
    'service_dispute_resolved', b.id
  FROM public.washers WHERE id = b.assigned_washer_id;
  RETURN jsonb_build_object('booking', to_jsonb(b), 'dispute', to_jsonb(d));
END;
$function$
;
SET check_function_bodies = on;
SET check_function_bodies = on;
SET check_function_bodies = on;
COMMIT;
