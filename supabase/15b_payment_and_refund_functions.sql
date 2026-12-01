-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
SET check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.cancel_overdue_paid_service_bookings()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  item record;
  cancelled_count integer := 0;
  paid_paise bigint;
begin
  for item in
    select b.id, b.customer_id, b.assigned_washer_id, b.status, b.platform_fee,
           p.id as payment_id, p.amount
      from public.bookings b
      join public.service_packages package on package.id=b.package_id
      join public.payments p on p.booking_id=b.id and p.status='paid'
        and lower(coalesce(p.provider,''))='razorpay'
        and nullif(p.provider_payment_id,'') is not null
     where b.status::text in ('payment_completed','washer_assigned','washer_on_the_way',
           'washer_arrived','otp_verified','service_started','service_completed')
       and b.service_validated_at is null
       and b.scheduled_date is not null and b.scheduled_start_time is not null
       and (((b.scheduled_date + b.scheduled_start_time) at time zone 'Asia/Kolkata')
           + make_interval(mins => coalesce(package.duration_minutes,60) + 30)) <= now()
       and not exists(select 1 from public.booking_cancellations c where c.booking_id=b.id)
       -- Payment-completed bookings with an unaccepted offer also expire after
       -- their service window, but only after at least one offer expired and
       -- there is no active offer or accepted washer remaining.
       and (b.status::text <> 'payment_completed' or (
         b.assigned_washer_id is null
         and exists(select 1 from public.booking_assignments expired_offer
           where expired_offer.booking_id=b.id and expired_offer.status in ('expired','rejected')
             and expired_offer.expires_at <= now())
         and not exists(select 1 from public.booking_assignments active_offer
           where active_offer.booking_id=b.id and active_offer.status='pending'
             and active_offer.expires_at > now())
         and not exists(select 1 from public.booking_assignments accepted_offer
           where accepted_offer.booking_id=b.id and accepted_offer.status='accepted')
       ))
     order by b.scheduled_date, b.scheduled_start_time
     limit 200
     for update of b skip locked
  loop
    paid_paise := round(item.amount * 100)::bigint;
    insert into public.booking_cancellations (
      booking_id, customer_id, payment_id, refund_amount_paise,
      platform_fee_paise, status, provider_status
    ) values (
      item.id, item.customer_id, item.payment_id, paid_paise,
      0, 'refund_pending', 'auto_service_deadline_exceeded'
    ) on conflict (booking_id) do nothing;

    if not found then continue; end if;

    update public.bookings set status='cancelled', updated_at=now()
      where id=item.id and service_validated_at is null;
    if not found then
      delete from public.booking_cancellations where booking_id=item.id
        and provider_status='auto_service_deadline_exceeded';
      continue;
    end if;

    update public.booking_assignments set status='cancelled', responded_at=now(),
      rejection_reason='Booking auto-cancelled because the paid service deadline passed.'
      where booking_id=item.id and status in ('pending','accepted');

    if item.assigned_washer_id is not null then
      update public.washers w set status='available', updated_at=now()
       where w.id=item.assigned_washer_id and w.status='busy'
         and not exists(select 1 from public.bookings other
          where other.assigned_washer_id=w.id and other.id<>item.id
            and other.status::text in ('washer_assigned','washer_on_the_way','washer_arrived',
              'otp_verified','service_started','service_completed'));
    end if;
    cancelled_count := cancelled_count + 1;
  end loop;
  return cancelled_count;
end $function$
;
CREATE OR REPLACE FUNCTION public.set_booking_payment_hold(p_booking_id uuid, p_actor_id uuid, p_action text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE b public.bookings%rowtype; v_action text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_actor_id
    AND role = 'super_admin' AND is_active = true) THEN
    RAISE EXCEPTION 'Primary Admin access is required to place or release payment holds.' USING errcode = '42501';
  END IF;
  IF p_action NOT IN ('hold','release') THEN RAISE EXCEPTION 'Choose hold or release.' USING errcode = '22023'; END IF;
  IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'Add a payment hold reason or release note (3 to 1000 characters).' USING errcode = '22023';
  END IF;
  SELECT * INTO b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found.' USING errcode = 'P0002'; END IF;
  IF b.status::text IN ('cancelled','refunded') THEN RAISE EXCEPTION 'Cancelled or refunded bookings cannot be put on hold.' USING errcode = '55000'; END IF;
  IF b.status::text = 'disputed' AND p_action = 'release' THEN
    RAISE EXCEPTION 'Resolve the open service dispute before releasing its payment hold.' USING errcode = '55000';
  END IF;
  IF p_action = 'hold' THEN
    IF b.payment_hold_at IS NOT NULL THEN RAISE EXCEPTION 'This booking already has a payment hold.' USING errcode = '55000'; END IF;
    IF EXISTS (SELECT 1 FROM public.washer_earnings earning
      LEFT JOIN public.finance_payout_items item ON item.earning_id = earning.id
      LEFT JOIN public.finance_operations operation ON operation.id = item.operation_id
      WHERE earning.booking_id = b.id AND earning.status = 'pending' AND operation.status IN ('reserved','pending','queued','processing')) THEN
      RAISE EXCEPTION 'A washer bank payout is already processing. Reconcile it before placing a hold.' USING errcode = '55000';
    END IF;
    IF EXISTS (SELECT 1 FROM public.supervisor_earnings earning
      WHERE earning.booking_id = b.id AND earning.payout_operation_id IS NOT NULL) THEN
      RAISE EXCEPTION 'A supervisor bank payout is already processing. Reconcile it before placing a hold.' USING errcode = '55000';
    END IF;
    UPDATE public.bookings SET payment_hold_at = now(), payment_hold_reason = btrim(p_reason),
      payment_hold_by = p_actor_id, updated_at = now() WHERE id = b.id RETURNING * INTO b;
    UPDATE public.washer_earnings SET status = 'held' WHERE booking_id = b.id AND status = 'pending';
    UPDATE public.supervisor_earnings SET status = 'held' WHERE booking_id = b.id AND status = 'pending' AND payout_operation_id IS NULL;
    v_action := 'held';
  ELSE
    IF b.payment_hold_at IS NULL THEN RAISE EXCEPTION 'This booking has no Admin payment hold.' USING errcode = '55000'; END IF;
    UPDATE public.bookings SET payment_hold_at = NULL, payment_hold_reason = NULL,
      payment_hold_by = NULL, updated_at = now() WHERE id = b.id RETURNING * INTO b;
    v_action := 'released';
  END IF;
  INSERT INTO public.booking_payment_hold_events(booking_id,actor_id,action,reason)
  VALUES (b.id,p_actor_id,v_action,btrim(p_reason));
  INSERT INTO public.notifications(user_id,title,message,type,reference_id)
  SELECT profile.id, CASE WHEN v_action = 'held' THEN 'Admin placed a payment hold' ELSE 'Admin released a payment hold' END,
    CASE WHEN v_action = 'held' THEN 'Earnings and payouts for booking ' || b.booking_number || ' are on hold: ' || btrim(p_reason)
      ELSE 'Admin released the payment hold for booking ' || b.booking_number || '. Eligibility will be checked again.' END,
    'payment_hold_' || v_action, b.id
  FROM public.profiles profile WHERE profile.role IN ('super_admin','sub_admin') AND profile.is_active = true;
  RETURN jsonb_build_object('booking',to_jsonb(b),'action',v_action);
END;
$function$
;
SET check_function_bodies = on;
SET check_function_bodies = on;
COMMIT;
