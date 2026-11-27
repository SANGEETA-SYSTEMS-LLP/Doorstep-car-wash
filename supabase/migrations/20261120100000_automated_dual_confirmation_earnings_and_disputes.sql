BEGIN;

-- Earnings are credited only after the washer submits completion, the service
-- is validated, the customer confirms, and a captured payment exists. The
-- existing earnings tables remain the immutable per-service credit ledger;
-- RazorpayX bank payouts remain a separate provider-confirmed operation.
ALTER TABLE public.service_packages
  ADD COLUMN IF NOT EXISTS supervisor_commission_percent numeric(5,2) NOT NULL DEFAULT 0
    CHECK (supervisor_commission_percent BETWEEN 0 AND 100);

ALTER TABLE public.service_packages
  DROP CONSTRAINT IF EXISTS service_packages_partner_commissions_check;
UPDATE public.service_packages
   SET supervisor_commission_percent = 100 - coalesce(washer_commission_percent, 0)
 WHERE coalesce(washer_commission_percent, 0) > 100 - supervisor_commission_percent;
ALTER TABLE public.service_packages
  ADD CONSTRAINT service_packages_partner_commissions_check
  CHECK (coalesce(washer_commission_percent, 0) + supervisor_commission_percent <= 100);

-- A missing/inactive supervisor must not erase their calculated share. Keep a
-- held ledger row that can be released once the assignment is corrected.
ALTER TABLE public.supervisor_earnings
  ALTER COLUMN supervisor_id DROP NOT NULL;
ALTER TABLE public.supervisor_earnings
  DROP CONSTRAINT IF EXISTS supervisor_earnings_status_check;
ALTER TABLE public.supervisor_earnings
  ADD CONSTRAINT supervisor_earnings_status_check
  CHECK (status IN ('pending','settled','held'));

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS customer_rejected_at timestamptz;
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS payment_hold_at timestamptz,
  ADD COLUMN IF NOT EXISTS payment_hold_reason text,
  ADD COLUMN IF NOT EXISTS payment_hold_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS washer_commission_percent_snapshot numeric(5,2),
  ADD COLUMN IF NOT EXISTS supervisor_commission_percent_snapshot numeric(5,2);

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_partner_commission_snapshot_check;
ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_partner_commission_snapshot_check
  CHECK (
    (washer_commission_percent_snapshot IS NULL OR washer_commission_percent_snapshot BETWEEN 0 AND 100)
    AND (supervisor_commission_percent_snapshot IS NULL OR supervisor_commission_percent_snapshot BETWEEN 0 AND 100)
    AND (washer_commission_percent_snapshot IS NULL OR supervisor_commission_percent_snapshot IS NULL
      OR washer_commission_percent_snapshot + supervisor_commission_percent_snapshot <= 100)
  );

ALTER TABLE public.washer_earnings
  ADD COLUMN IF NOT EXISTS supervisor_amount numeric(12,2) NOT NULL DEFAULT 0
    CHECK (supervisor_amount >= 0);
ALTER TABLE public.washer_earnings
  DROP CONSTRAINT IF EXISTS washer_earnings_partner_distribution_check;
UPDATE public.washer_earnings washer
   SET supervisor_amount = supervisor.supervisor_amount
  FROM public.supervisor_earnings supervisor
 WHERE supervisor.booking_id = washer.booking_id
   AND washer.supervisor_amount = 0;

-- Do not impose new split arithmetic on historical earnings: older rows used
-- different gross/platform semantics and are immutable ledger history. Enforce
-- the available funds boundary for rows created by this workflow only.
CREATE OR REPLACE FUNCTION public.validate_new_partner_earning_distribution()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $function$
BEGIN
  IF NEW.washer_amount + NEW.supervisor_amount + NEW.platform_commission > NEW.gross_amount + 0.02 THEN
    RAISE EXCEPTION 'Partner earning distribution exceeds the collected service amount.' USING errcode = '23514';
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS washer_earnings_validate_new_partner_distribution ON public.washer_earnings;
CREATE TRIGGER washer_earnings_validate_new_partner_distribution
BEFORE INSERT OR UPDATE OF gross_amount, washer_amount, supervisor_amount, platform_commission
ON public.washer_earnings
FOR EACH ROW WHEN (NEW.supervisor_amount > 0)
EXECUTE FUNCTION public.validate_new_partner_earning_distribution();

CREATE TABLE IF NOT EXISTS public.booking_service_disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  resolution_note text,
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS booking_service_disputes_one_open_per_booking
  ON public.booking_service_disputes (booking_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS booking_service_disputes_status_created_idx
  ON public.booking_service_disputes (status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.booking_payment_hold_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('held','released')),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS booking_payment_hold_events_booking_created_idx
  ON public.booking_payment_hold_events (booking_id, created_at DESC);
ALTER TABLE public.booking_payment_hold_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.booking_payment_hold_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.booking_payment_hold_events TO service_role;

CREATE OR REPLACE FUNCTION public.set_booking_payment_hold(
  p_booking_id uuid, p_actor_id uuid, p_action text, p_reason text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.set_booking_payment_hold(uuid,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_booking_payment_hold(uuid,uuid,text,text) TO service_role;

CREATE TABLE IF NOT EXISTS public.booking_finance_eligibility_events (
  booking_id uuid PRIMARY KEY REFERENCES public.bookings(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.booking_finance_eligibility_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.booking_finance_eligibility_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.booking_finance_eligibility_events TO service_role;

CREATE OR REPLACE FUNCTION public.notify_service_finance_eligibility()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
DECLARE v_new_event uuid;
BEGIN
  IF NEW.status::text <> 'payment_completed' OR NEW.customer_confirmed_at IS NULL
     OR NEW.service_validated_at IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.payments payment WHERE payment.booking_id = NEW.id
       AND payment.status = 'paid' AND payment.amount >= NEW.total_amount) THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.booking_finance_eligibility_events (booking_id) VALUES (NEW.id)
    ON CONFLICT (booking_id) DO NOTHING RETURNING booking_id INTO v_new_event;
  IF v_new_event IS NULL THEN RETURN NEW; END IF;

  INSERT INTO public.notifications(user_id,title,message,type,reference_id)
  SELECT profile.id, 'Service completion verified · finance eligible',
    'Both service confirmations and captured payment are verified. Review the earning breakdown and payout status in Admin → Accounts and finance.',
    'service_finance_eligible', NEW.id
  FROM public.profiles profile WHERE profile.role IN ('super_admin','sub_admin') AND profile.is_active = true;

  INSERT INTO public.notifications(user_id,title,message,type,reference_id)
  SELECT washer.user_id, 'Service completion confirmed',
    'The customer confirmed the service and payment is collected. Your internal earnings credit is being recorded in My earnings.',
    'service_finance_eligible', NEW.id
  FROM public.washers washer WHERE washer.id = NEW.assigned_washer_id;

  INSERT INTO public.notifications(user_id,title,message,type,reference_id)
  SELECT washer.supervisor_id, 'Supervisor commission eligible',
    'The completed, paid service is eligible for your supervisor earnings ledger.',
    'service_finance_eligible', NEW.id
  FROM public.washers washer
  JOIN public.profiles supervisor ON supervisor.id = washer.supervisor_id
    AND supervisor.role = 'supervisor' AND supervisor.is_active = true
  WHERE washer.id = NEW.assigned_washer_id
    AND coalesce(NEW.supervisor_commission_percent_snapshot, 0) > 0;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS bookings_notify_service_finance_eligibility ON public.bookings;
CREATE TRIGGER bookings_notify_service_finance_eligibility
AFTER UPDATE OF status, customer_confirmed_at, service_validated_at ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.notify_service_finance_eligibility();

CREATE OR REPLACE FUNCTION public.release_held_supervisor_earnings(p_supervisor_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
BEGIN
  IF p_supervisor_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_supervisor_id AND role = 'supervisor' AND is_active = true
  ) THEN RETURN; END IF;
  UPDATE public.supervisor_earnings earning
     SET supervisor_id = p_supervisor_id, status = 'pending'
    FROM public.bookings booking
    JOIN public.washers washer ON washer.id = booking.assigned_washer_id
   WHERE earning.booking_id = booking.id
     AND washer.supervisor_id = p_supervisor_id
     AND earning.supervisor_id IS NULL AND earning.status = 'held'
     AND booking.customer_confirmed_at IS NOT NULL
     AND booking.status::text IN ('customer_confirmed','payment_completed','closed')
     AND EXISTS (SELECT 1 FROM public.payments payment WHERE payment.booking_id = booking.id
       AND payment.status = 'paid' AND payment.amount >= booking.total_amount);
END;
$function$;

CREATE OR REPLACE FUNCTION public.release_held_supervisor_earnings_after_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
BEGIN
  IF NEW.supervisor_id IS DISTINCT FROM OLD.supervisor_id AND NEW.supervisor_id IS NOT NULL THEN
    PERFORM public.release_held_supervisor_earnings(NEW.supervisor_id);
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS washers_release_held_supervisor_earnings ON public.washers;
CREATE TRIGGER washers_release_held_supervisor_earnings
AFTER UPDATE OF supervisor_id ON public.washers
FOR EACH ROW EXECUTE FUNCTION public.release_held_supervisor_earnings_after_link();

CREATE OR REPLACE FUNCTION public.release_held_supervisor_earnings_after_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
BEGIN
  IF NEW.role = 'supervisor' AND NEW.is_active = true
     AND (OLD.is_active IS DISTINCT FROM NEW.is_active OR OLD.role IS DISTINCT FROM NEW.role) THEN
    PERFORM public.release_held_supervisor_earnings(NEW.id);
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS profiles_release_held_supervisor_earnings ON public.profiles;
CREATE TRIGGER profiles_release_held_supervisor_earnings
AFTER UPDATE OF role, is_active ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.release_held_supervisor_earnings_after_profile();

REVOKE ALL ON FUNCTION public.release_held_supervisor_earnings(uuid) FROM PUBLIC, anon, authenticated;

-- Existing pending credits without the customer's confirmation are quarantined
-- unless they have already been reserved for a provider payout.
UPDATE public.washer_earnings earning SET status = 'held'
  FROM public.bookings booking
 WHERE booking.id = earning.booking_id AND earning.status = 'pending'
   AND (booking.customer_confirmed_at IS NULL OR booking.status::text = 'disputed')
   AND NOT EXISTS (SELECT 1 FROM public.finance_payout_items item WHERE item.earning_id = earning.id);
UPDATE public.supervisor_earnings earning SET status = 'held'
  FROM public.bookings booking
 WHERE booking.id = earning.booking_id AND earning.status = 'pending'
   AND earning.payout_operation_id IS NULL
   AND (booking.customer_confirmed_at IS NULL OR booking.status::text = 'disputed');

ALTER TABLE public.booking_service_disputes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.booking_service_disputes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.booking_service_disputes TO service_role;

CREATE OR REPLACE FUNCTION public.reject_customer_service(
  p_booking_id uuid, p_user_id uuid, p_reason text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.resolve_booking_service_dispute(
  p_dispute_id uuid, p_actor_id uuid, p_resolution_note text, p_action text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.reject_customer_service(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.resolve_booking_service_dispute(uuid,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reject_customer_service(uuid,uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.resolve_booking_service_dispute(uuid,uuid,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.set_booking_payment_hold(uuid,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_booking_payment_hold(uuid,uuid,text,text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
