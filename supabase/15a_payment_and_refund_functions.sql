-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
SET check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.complete_booking_payment(p_payment_id uuid, p_provider_payment_id text, p_provider_method text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_payment public.payments%rowtype;
  v_booking public.bookings%rowtype;
  v_outcome text;
BEGIN
  SELECT * INTO v_payment FROM public.payments
   WHERE id = p_payment_id AND lower(coalesce(provider, '')) = 'razorpay';
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found.' USING errcode = 'P0002'; END IF;
  SELECT * INTO v_booking FROM public.bookings WHERE id = v_payment.booking_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found.' USING errcode = 'P0002'; END IF;
  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF v_payment.status = 'paid' THEN
    IF v_payment.provider_payment_id IS DISTINCT FROM p_provider_payment_id THEN
      RAISE EXCEPTION 'Payment was completed with a different provider payment.' USING errcode = '23505';
    END IF;
  ELSE
    IF v_payment.status <> 'created' OR p_provider_payment_id IS NULL OR btrim(p_provider_payment_id) = '' THEN
      RAISE EXCEPTION 'Payment is not an active captured payment.' USING errcode = '55000';
    END IF;
    UPDATE public.payments SET status = 'paid', provider_payment_id = p_provider_payment_id,
      provider_method = coalesce(nullif(p_provider_method, ''), provider_method),
      paid_at = coalesce(paid_at, now()), updated_at = now()
     WHERE id = p_payment_id RETURNING * INTO v_payment;
  END IF;

  IF v_booking.status::text = 'cancelled' THEN
    v_outcome := 'cancelled';
  ELSE
    IF v_booking.status::text NOT IN (
      'pending','confirmed','finding_washer','support_escalated','washer_assigned',
      'washer_on_the_way','washer_arrived','otp_verified','service_started',
      'service_completed','customer_confirmed','payment_completed','closed'
    ) THEN RAISE EXCEPTION 'Booking cannot be completed for payment.' USING errcode = '55000'; END IF;
    IF abs(v_payment.amount - v_booking.total_amount) > 0.01 THEN
      RAISE EXCEPTION 'Payment amount does not match the booking.' USING errcode = '22023';
    END IF;
    IF v_booking.status::text NOT IN ('customer_confirmed','payment_completed','closed') THEN
      UPDATE public.bookings SET status = 'payment_completed', requires_supervisor = true, updated_at = now()
       WHERE id = v_booking.id RETURNING * INTO v_booking;
    END IF;
    v_outcome := 'completed';
  END IF;
  RETURN jsonb_build_object('success', true, 'outcome', v_outcome,
    'booking_id', v_booking.id, 'status', v_booking.status);
END;
$function$
;
CREATE OR REPLACE FUNCTION public.reserve_razorpay_payment_order(p_booking_id uuid, p_customer_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  b public.bookings%rowtype;
  p public.payments%rowtype;
  made boolean := false;
BEGIN
  SELECT * INTO b FROM public.bookings
   WHERE id = p_booking_id AND customer_id = p_customer_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found.' USING errcode = 'P0002'; END IF;
  IF lower(coalesce(b.payment_method::text, '')) IN ('cod', 'cash') THEN
    RAISE EXCEPTION 'Cash on delivery is unavailable. Create a booking and complete online payment.' USING errcode = '55000';
  END IF;
  IF b.status::text IN ('cancelled', 'expired') THEN
    RAISE EXCEPTION 'This booking is not available for checkout.' USING errcode = '55000';
  END IF;
  IF b.status::text = 'pending' AND b.created_at <= now() - interval '30 minutes' THEN
    RAISE EXCEPTION 'The booking payment window has expired.' USING errcode = '55000';
  END IF;
  IF b.status::text NOT IN (
    'pending', 'confirmed', 'finding_washer', 'support_escalated',
    'washer_assigned', 'washer_on_the_way', 'washer_arrived', 'otp_verified',
    'service_started', 'service_completed', 'customer_confirmed',
    'payment_completed', 'closed'
  ) THEN
    RAISE EXCEPTION 'This booking is not eligible for online payment.' USING errcode = '55000';
  END IF;
  IF b.total_amount IS NULL OR b.total_amount <= 0 THEN
    RAISE EXCEPTION 'Invalid booking amount.' USING errcode = '22023';
  END IF;

  UPDATE public.payments SET status = 'failed', updated_at = now()
   WHERE booking_id = p_booking_id AND status = 'created'
     AND provider_order_id IS NULL AND updated_at <= now() - interval '30 seconds';
  SELECT * INTO p FROM public.payments
   WHERE booking_id = p_booking_id AND status IN ('created', 'paid')
   ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.payments(booking_id, customer_id, amount, payment_method, status, provider)
    VALUES (p_booking_id, p_customer_id, b.total_amount, 'online', 'created', 'razorpay')
    RETURNING * INTO p;
    made := true;
  END IF;
  RETURN jsonb_build_object('booking', to_jsonb(b), 'payment', to_jsonb(p), 'created', made);
END;
$function$
;
CREATE OR REPLACE FUNCTION public.require_online_booking_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF lower(coalesce(NEW.payment_method::text, '')) IN ('cod', 'cash') THEN
    RAISE EXCEPTION 'Cash on delivery is unavailable. Complete online payment to confirm this booking.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.link_service_failure_refund(p_report uuid, p_operation uuid, p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare report public.service_failure_reports%rowtype; op public.finance_operations%rowtype;
begin
 if not exists(select 1 from profiles where id=p_actor and role in ('accountant','sub_admin','super_admin') and is_active) then raise exception 'Finance role required.'; end if;
 select * into report from service_failure_reports where id=p_report for update;
 if not found then raise exception 'Service failure report not found.'; end if;
 if report.status = 'refund_processed' then raise exception 'This service failure refund is already processed.'; end if;
 select * into op from finance_operations where id=p_operation and kind='refund' and payment_id=report.payment_id;
 if not found then raise exception 'Refund operation does not match this report payment.'; end if;
 if op.amount_paise <> (select round(amount*100) from payments where id=report.payment_id) then raise exception 'The incomplete-service report requires a full refund of the captured payment.'; end if;
 if report.finance_operation_id is not null and report.finance_operation_id<>p_operation then raise exception 'A refund operation is already linked to this case.'; end if;
 if op.status='failed' and op.provider_id is null then raise exception 'This refund draft was cancelled before submission.'; end if;
 update service_failure_reports set finance_operation_id=p_operation, reviewed_by=p_actor,
   status=case when op.status='processed' then 'refund_processed' when op.status='failed' then 'refund_failed' else 'refund_pending' end,
   updated_at=now() where id=p_report returning * into report;
 return to_jsonb(report);
end $function$
;
SET check_function_bodies = on;
COMMIT;
