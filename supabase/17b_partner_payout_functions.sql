-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
SET check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.block_retired_partner_payouts()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  RAISE EXCEPTION 'Automated partner payouts are disabled. Use the manual partner payout ledger.' USING errcode='55000';
END;
$function$
;
CREATE OR REPLACE FUNCTION public.sync_manual_partner_payouts(p_booking_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE b public.bookings%rowtype; e record; v_recipient uuid; v_amount numeric(12,2);
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = p_booking_id;
  IF NOT FOUND OR b.payment_hold_at IS NOT NULL OR b.status::text NOT IN ('customer_confirmed','payment_completed','closed')
     OR b.service_validated_at IS NULL OR b.customer_confirmed_at IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.partner_payout_approvals a WHERE a.booking_id=b.id)
     OR NOT EXISTS (SELECT 1 FROM public.payments p WHERE p.booking_id=b.id AND p.status='paid' AND p.amount>=b.total_amount
       AND lower(coalesce(p.payment_method::text,'')) NOT IN ('cod','cash'))
     OR EXISTS (SELECT 1 FROM public.booking_service_disputes d WHERE d.booking_id=b.id AND d.status='open') THEN RETURN; END IF;

  FOR e IN SELECT id,washer_id,washer_amount,status FROM public.washer_earnings WHERE booking_id=b.id LOOP
    SELECT washer.user_id INTO v_recipient FROM public.washers washer JOIN public.profiles profile
      ON profile.id=washer.user_id AND profile.role='washer' AND profile.is_active
    WHERE washer.id=e.washer_id AND washer.is_active AND washer.is_verified;
    v_amount := e.washer_amount;
    IF v_recipient IS NOT NULL AND e.status='pending' AND v_amount>0
       AND NOT EXISTS (SELECT 1 FROM public.finance_payout_items item WHERE item.earning_id=e.id) THEN
      INSERT INTO public.partner_payouts(booking_id,earning_id,recipient_id,recipient_type,amount)
      VALUES (b.id,e.id,v_recipient,'washer',v_amount) ON CONFLICT (earning_id) DO NOTHING;
    END IF;
  END LOOP;

  FOR e IN SELECT id,supervisor_id,supervisor_amount,status FROM public.supervisor_earnings WHERE booking_id=b.id LOOP
    v_recipient := e.supervisor_id; v_amount := e.supervisor_amount;
    IF v_recipient IS NOT NULL AND e.status='pending' AND v_amount>0
       AND e.id IN (SELECT se.id FROM public.supervisor_earnings se WHERE se.booking_id=b.id AND se.payout_operation_id IS NULL)
       AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_recipient AND p.role='supervisor' AND p.is_active) THEN
      INSERT INTO public.partner_payouts(booking_id,earning_id,recipient_id,recipient_type,amount)
      VALUES (b.id,e.id,v_recipient,'supervisor',v_amount) ON CONFLICT (earning_id) DO NOTHING;
    END IF;
  END LOOP;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.audit_manual_payout_creation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  INSERT INTO public.payout_audit_logs(payout_id,action,new_status,remarks)
  VALUES(NEW.id,'created','pending','Automatically generated from verified service earnings.');
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.protect_manual_payout_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_TABLE_NAME='partner_payouts' THEN
    IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'Payout history cannot be deleted.' USING errcode='55000'; END IF;
    IF OLD.status='paid' THEN RAISE EXCEPTION 'Paid payout records are immutable.' USING errcode='55000'; END IF;
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.booking_id IS DISTINCT FROM OLD.booking_id OR NEW.earning_id IS DISTINCT FROM OLD.earning_id
      OR NEW.recipient_id IS DISTINCT FROM OLD.recipient_id OR NEW.recipient_type IS DISTINCT FROM OLD.recipient_type OR NEW.amount IS DISTINCT FROM OLD.amount
      OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Payout identity and calculated amount are immutable.' USING errcode='55000';
    END IF;
    IF NEW.status='paid' AND NOT EXISTS (SELECT 1 FROM public.payout_transactions t WHERE t.payout_id=OLD.id AND t.status='successful' AND t.amount=OLD.amount) THEN
      RAISE EXCEPTION 'A payout requires a successful transaction record before it can be marked paid.' USING errcode='55000';
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Payout transaction and audit history cannot be changed or deleted.' USING errcode='55000';
END;
$function$
;
CREATE OR REPLACE FUNCTION public.sync_manual_partner_payouts_trigger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
    DECLARE v_booking_id uuid;
    BEGIN
      IF TG_TABLE_NAME = 'bookings' THEN v_booking_id := NEW.id;
      ELSIF TG_TABLE_NAME IN ('payments','washer_earnings','supervisor_earnings') THEN v_booking_id := NEW.booking_id;
      ELSE RAISE EXCEPTION 'Unsupported table for partner payout trigger: %', TG_TABLE_NAME;
      END IF;
      IF v_booking_id IS NULL THEN RAISE EXCEPTION 'Booking ID is missing for table %', TG_TABLE_NAME; END IF;
      PERFORM public.sync_manual_partner_payouts(v_booking_id);
      RETURN NEW;
    END; $function$
;
CREATE OR REPLACE FUNCTION public.sync_manual_partner_payouts_after_legacy_release()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  PERFORM public.sync_manual_partner_payouts(earning.booking_id)
    FROM public.washer_earnings earning WHERE earning.id=OLD.earning_id;
  RETURN OLD;
END;
$function$
;
SET check_function_bodies = on;
COMMIT;
