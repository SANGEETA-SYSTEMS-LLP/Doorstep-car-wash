-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
SET check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.confirm_customer_service(p_booking_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE b public.bookings%rowtype;
BEGIN
 SELECT b0.* INTO b FROM public.bookings b0 JOIN public.customers c ON c.id=b0.customer_id
 WHERE b0.id=p_booking_id AND c.user_id=p_user_id FOR UPDATE OF b0;
 IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found.'; END IF;
 IF b.status::text IN ('customer_confirmed','payment_completed','closed') THEN RETURN to_jsonb(b); END IF;
 IF b.status::text <> 'service_completed' OR b.service_validated_at IS NULL THEN
 RAISE EXCEPTION 'Service photos must be validated before customer confirmation.'; END IF;
 UPDATE public.bookings SET status='customer_confirmed', customer_confirmed_at=now() WHERE id=b.id RETURNING * INTO b;
 IF EXISTS(SELECT 1 FROM public.payments WHERE booking_id=b.id AND status='paid' AND amount>=b.total_amount) THEN
 UPDATE public.bookings SET status='payment_completed' WHERE id=b.id RETURNING * INTO b;
 END IF;
 RETURN to_jsonb(b);
END $function$
;
CREATE OR REPLACE FUNCTION public.complete_confirmed_paid_booking()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NEW.status::text='paid' THEN
 UPDATE public.bookings SET status='payment_completed'
 WHERE id=NEW.booking_id AND status='customer_confirmed' AND total_amount<=NEW.amount;
 END IF;
 RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.cancel_customer_booking(p_booking_id uuid, p_customer_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_customer_id uuid;
  v_booking public.bookings%rowtype;
  v_payment public.payments%rowtype;
  v_cancel public.booking_cancellations%rowtype;
  v_has_payment boolean := false;
  v_payment_paid boolean := false;
  v_paid_paise bigint := 0;
  v_fee_paise bigint := 0;
  v_refund_paise bigint := 0;
BEGIN
  SELECT id INTO v_customer_id FROM public.customers WHERE user_id = p_customer_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer profile not found.' USING errcode = '42501'; END IF;

  SELECT * INTO v_booking FROM public.bookings
   WHERE id = p_booking_id AND customer_id = v_customer_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found.' USING errcode = 'P0002'; END IF;

  SELECT * INTO v_cancel FROM public.booking_cancellations WHERE booking_id = p_booking_id;
  IF FOUND THEN RETURN to_jsonb(v_cancel); END IF;

  IF v_booking.status::text NOT IN (
    'pending', 'confirmed', 'finding_washer', 'support_escalated', 'washer_assigned',
    'washer_on_the_way', 'washer_arrived', 'otp_verified'
  ) THEN
    RAISE EXCEPTION 'This booking can no longer be cancelled online.' USING errcode = '55000';
  END IF;

  -- Lock the active online payment. If it is still created, record the payment
  -- against the cancellation and wait for its final provider outcome instead
  -- of blocking cancellation. Capture handlers refund any late successful pay.
  SELECT * INTO v_payment FROM public.payments
   WHERE booking_id = p_booking_id AND status IN ('created', 'paid')
     AND lower(coalesce(payment_method::text, '')) NOT IN ('cod', 'cash')
   ORDER BY paid_at DESC NULLS LAST, created_at DESC
   LIMIT 1 FOR UPDATE;
  v_has_payment := FOUND;
  v_payment_paid := v_has_payment AND v_payment.status = 'paid';
  v_fee_paise := round(greatest(coalesce(v_booking.platform_fee, 0), 0) * 100)::bigint;

  IF v_payment_paid THEN
    IF nullif(v_payment.provider_payment_id, '') IS NULL THEN
      RAISE EXCEPTION 'Paid payment is missing its provider reference; contact support before cancelling.' USING errcode = '55000';
    END IF;
    v_paid_paise := round(v_payment.amount * 100)::bigint;
    v_refund_paise := greatest(v_paid_paise - v_fee_paise, 0);
  END IF;

  INSERT INTO public.booking_cancellations (
    booking_id, customer_id, payment_id, refund_amount_paise,
    platform_fee_paise, status, provider_status
  ) VALUES (
    p_booking_id, v_customer_id,
    CASE WHEN v_has_payment THEN v_payment.id ELSE NULL END,
    v_refund_paise, v_fee_paise,
    CASE WHEN v_payment_paid AND v_refund_paise > 0 THEN 'refund_pending' ELSE 'cancelled' END,
    CASE WHEN v_has_payment AND NOT v_payment_paid THEN 'awaiting_payment' ELSE NULL END
  ) RETURNING * INTO v_cancel;

  UPDATE public.bookings SET status = 'cancelled', updated_at = now()
   WHERE id = p_booking_id;
  UPDATE public.booking_assignments
     SET status = 'cancelled', responded_at = now(),
         rejection_reason = 'Booking cancelled by customer.'
   WHERE booking_id = p_booking_id AND status IN ('pending', 'accepted');

  IF v_booking.assigned_washer_id IS NOT NULL THEN
    UPDATE public.washers w SET status = 'available', updated_at = now()
     WHERE w.id = v_booking.assigned_washer_id AND w.status = 'busy'
       AND NOT EXISTS (
         SELECT 1 FROM public.bookings b
          WHERE b.assigned_washer_id = w.id AND b.id <> p_booking_id
            AND b.status::text IN ('washer_assigned', 'washer_on_the_way', 'washer_arrived', 'otp_verified', 'service_started', 'service_completed')
       );
  END IF;

  RETURN to_jsonb(v_cancel);
END;
$function$
;
SET check_function_bodies = on;
COMMIT;
