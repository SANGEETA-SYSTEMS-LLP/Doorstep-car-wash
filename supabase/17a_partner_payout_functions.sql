-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
SET check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.reserve_supervisor_payout(p_id uuid, p_supervisor_id uuid, p_actor uuid, p_reason text, p_account_number text)
 RETURNS supervisor_payout_operations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_operation public.supervisor_payout_operations%rowtype; v_amount bigint;
BEGIN
  -- This function is service-role-only, so p_actor is supplied by the API.
  -- Validate that actor at the database boundary instead of trusting caller
  -- role checks alone; a mismatched/inactive actor cannot reserve a payout.
  IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_actor AND role IN ('accountant','super_admin') AND is_active = true) THEN
    RAISE EXCEPTION 'Finance role required.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_supervisor_id AND role = 'supervisor' AND is_active = true) THEN
    RAISE EXCEPTION 'Active supervisor not found.';
  END IF;
  SELECT * INTO v_operation FROM public.supervisor_payout_operations WHERE id = p_id;
  IF FOUND THEN
    IF v_operation.supervisor_id <> p_supervisor_id OR v_operation.created_by <> p_actor THEN RAISE EXCEPTION 'Payout request ID is already used.'; END IF;
    RETURN v_operation;
  END IF;
  PERFORM id FROM public.supervisor_earnings WHERE supervisor_id = p_supervisor_id AND status = 'pending' AND payout_operation_id IS NULL FOR UPDATE;
  SELECT round(sum(supervisor_amount) * 100)::bigint INTO v_amount FROM public.supervisor_earnings
   WHERE supervisor_id = p_supervisor_id AND status = 'pending' AND payout_operation_id IS NULL;
  IF coalesce(v_amount, 0) < 100 THEN RAISE EXCEPTION 'No eligible supervisor earnings are available.'; END IF;
  INSERT INTO public.supervisor_payout_operations(id, supervisor_id, amount_paise, reason, created_by,
    provider_request) VALUES (p_id, p_supervisor_id, v_amount, p_reason, p_actor,
      jsonb_build_object('account_number', p_account_number)) RETURNING * INTO v_operation;
  UPDATE public.supervisor_earnings SET payout_operation_id = p_id
   WHERE supervisor_id = p_supervisor_id AND status = 'pending' AND payout_operation_id IS NULL;
  RETURN v_operation;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.reconcile_supervisor_payout(p_id uuid, p_provider_id text, p_status text)
 RETURNS supervisor_payout_operations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_operation public.supervisor_payout_operations%rowtype; v_status text;
BEGIN
  SELECT * INTO v_operation FROM public.supervisor_payout_operations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Supervisor payout not found.'; END IF;
  IF p_provider_id IS NULL OR p_provider_id = '' THEN RAISE EXCEPTION 'Provider payout ID is required.'; END IF;
  IF v_operation.provider_id IS NOT NULL AND v_operation.provider_id <> p_provider_id THEN
    RAISE EXCEPTION 'Provider payout ID does not match the reserved operation.';
  END IF;
  v_status := CASE lower(p_status)
    WHEN 'pending' THEN 'pending' WHEN 'queued' THEN 'pending' WHEN 'processing' THEN 'pending' WHEN 'initiated' THEN 'pending'
    WHEN 'processed' THEN 'processed' WHEN 'failed' THEN 'failed' WHEN 'reversed' THEN 'reversed'
    WHEN 'cancelled' THEN 'failed' WHEN 'rejected' THEN 'failed' ELSE NULL END;
  IF v_status IS NULL THEN RAISE EXCEPTION 'Unsupported payout status.'; END IF;
  -- Terminal results are monotonic: stale provider reads/events must never
  -- reopen a completed or failed transfer. Only failed may advance to a later
  -- processed result after a fresh provider reconciliation.
  IF v_operation.status IN ('processed','reversed','cancelled') THEN RETURN v_operation; END IF;
  IF v_operation.status = 'failed' AND v_status <> 'processed' THEN RETURN v_operation; END IF;
  UPDATE public.supervisor_payout_operations SET provider_id = coalesce(provider_id, p_provider_id),
    provider_status = p_status, status = v_status, updated_at = now(),
    processed_at = CASE WHEN v_status = 'processed' THEN coalesce(processed_at, now()) ELSE processed_at END
   WHERE id = p_id RETURNING * INTO v_operation;
  IF v_status = 'processed' THEN
    UPDATE public.supervisor_earnings SET status = 'settled', settled_at = coalesce(settled_at, now()) WHERE payout_operation_id = p_id;
  ELSIF v_status IN ('failed','reversed') THEN
    UPDATE public.supervisor_earnings SET payout_operation_id = NULL WHERE payout_operation_id = p_id AND status = 'pending';
  END IF;
  RETURN v_operation;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.validate_new_partner_earning_distribution()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.washer_amount + NEW.supervisor_amount + NEW.platform_commission > NEW.gross_amount + 0.02 THEN
    RAISE EXCEPTION 'Partner earning distribution exceeds the collected service amount.' USING errcode = '23514';
  END IF;
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.release_held_supervisor_earnings(p_supervisor_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.release_held_supervisor_earnings_after_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.supervisor_id IS DISTINCT FROM OLD.supervisor_id AND NEW.supervisor_id IS NOT NULL THEN
    PERFORM public.release_held_supervisor_earnings(NEW.supervisor_id);
  END IF;
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.release_held_supervisor_earnings_after_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.role = 'supervisor' AND NEW.is_active = true
     AND (OLD.is_active IS DISTINCT FROM NEW.is_active OR OLD.role IS DISTINCT FROM NEW.role) THEN
    PERFORM public.release_held_supervisor_earnings(NEW.id);
  END IF;
  RETURN NEW;
END;
$function$
;
SET check_function_bodies = on;
COMMIT;
