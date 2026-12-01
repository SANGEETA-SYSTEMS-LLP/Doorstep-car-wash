-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
SET check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.record_manual_payout_transaction(p_payout_id uuid, p_actor_id uuid, p_payment_method text, p_reference text, p_amount numeric, p_payment_date timestamp with time zone, p_status text, p_notes text DEFAULT NULL::text, p_proof_path text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE p public.partner_payouts%rowtype; t public.payout_transactions%rowtype; v_profile public.profiles%rowtype; v_old_status text;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id=p_actor_id AND is_active AND role IN ('accountant','super_admin') FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Only an active Admin or Accountant may record manual payouts.' USING errcode='42501'; END IF;
  SELECT * INTO p FROM public.partner_payouts WHERE id=p_payout_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payout not found.' USING errcode='P0002'; END IF;
  IF p.status='paid' THEN RAISE EXCEPTION 'A paid payout is immutable.' USING errcode='55000'; END IF;
  IF p.status='cancelled' THEN RAISE EXCEPTION 'A cancelled payout cannot be paid.' USING errcode='55000'; END IF;
  v_old_status := p.status;
  IF NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.id=p.booking_id AND b.payment_hold_at IS NULL
    AND b.status::text IN ('customer_confirmed','payment_completed','closed') AND b.customer_confirmed_at IS NOT NULL
    AND b.service_validated_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.booking_service_disputes d WHERE d.booking_id=b.id AND d.status='open')
    AND EXISTS (SELECT 1 FROM public.payments payment WHERE payment.booking_id=b.id AND payment.status='paid' AND payment.amount>=b.total_amount
      AND lower(coalesce(payment.payment_method::text,'')) NOT IN ('cod','cash'))) THEN
    RAISE EXCEPTION 'Booking confirmations, captured payment, or payout eligibility changed. Keep this payout pending until resolved.' USING errcode='55000';
  END IF;
  IF p.recipient_type='washer' AND NOT EXISTS (SELECT 1 FROM public.washer_earnings e JOIN public.washers w ON w.id=e.washer_id
    WHERE e.id=p.earning_id AND e.booking_id=p.booking_id AND w.user_id=p.recipient_id AND e.status='pending' AND e.washer_amount=p.amount
    AND NOT EXISTS (SELECT 1 FROM public.finance_payout_items item WHERE item.earning_id=e.id)) THEN
    RAISE EXCEPTION 'Washer earning is no longer eligible for manual payout.' USING errcode='55000';
  ELSIF p.recipient_type='supervisor' AND NOT EXISTS (SELECT 1 FROM public.supervisor_earnings e
    WHERE e.id=p.earning_id AND e.booking_id=p.booking_id AND e.supervisor_id=p.recipient_id AND e.status='pending'
    AND e.supervisor_amount=p.amount AND e.payout_operation_id IS NULL) THEN
    RAISE EXCEPTION 'Supervisor earning is no longer eligible for manual payout.' USING errcode='55000';
  END IF;
  IF p_payment_method NOT IN ('upi','bank_transfer') OR p_status NOT IN ('successful','failed') THEN RAISE EXCEPTION 'Choose a supported method and transaction result.' USING errcode='22023'; END IF;
  IF p_status='successful' AND (p_reference IS NULL OR char_length(btrim(p_reference)) NOT BETWEEN 3 AND 120) THEN RAISE EXCEPTION 'Enter the actual UTR or transaction reference.' USING errcode='22023'; END IF;
  IF p_status='failed' AND p_reference IS NOT NULL AND char_length(btrim(p_reference)) NOT BETWEEN 3 AND 120 THEN RAISE EXCEPTION 'Transaction reference must be 3 to 120 characters when supplied.' USING errcode='22023'; END IF;
  IF p_amount IS NULL OR p_amount<=0 OR round(p_amount,2)<>p.amount THEN RAISE EXCEPTION 'Entered amount must match the calculated payout amount.' USING errcode='22023'; END IF;
  IF p_payment_date IS NULL OR p_payment_date>now()+interval '1 day' THEN RAISE EXCEPTION 'Enter a valid payment date.' USING errcode='22023'; END IF;
  IF p_notes IS NOT NULL AND char_length(p_notes)>1000 THEN RAISE EXCEPTION 'Notes are too long.' USING errcode='22023'; END IF;
  INSERT INTO public.payout_transactions(payout_id,payment_method,transaction_reference,amount,payment_date,status,notes,proof_path,recorded_by)
  VALUES(p.id,p_payment_method,nullif(btrim(p_reference),''),p.amount,p_payment_date,p_status,nullif(btrim(p_notes),''),p_proof_path,p_actor_id) RETURNING * INTO t;
  UPDATE public.partner_payouts SET status=CASE WHEN p_status='successful' THEN 'paid' ELSE 'failed' END,
    paid_at=CASE WHEN p_status='successful' THEN p_payment_date ELSE NULL END,updated_at=now()
  WHERE id=p.id RETURNING * INTO p;
  IF p_status='successful' THEN
    IF p.recipient_type='washer' THEN UPDATE public.washer_earnings SET status='settled',settled_at=p_payment_date WHERE id=p.earning_id;
    ELSE UPDATE public.supervisor_earnings SET status='settled',settled_at=p_payment_date WHERE id=p.earning_id; END IF;
    INSERT INTO public.notifications(user_id,title,message,type,reference_id)
    VALUES(p.recipient_id,'Payout recorded', 'A manual payout of INR '||to_char(p.amount,'FM999999990.00')||' for booking '||p.booking_id||' was recorded.', 'partner_payout_paid',p.booking_id);
  END IF;
  INSERT INTO public.payout_audit_logs(payout_id,admin_id,action,old_status,new_status,remarks)
  VALUES(p.id,p_actor_id,CASE WHEN p_status='successful' THEN 'marked_paid' ELSE 'payment_failed' END,
    v_old_status,p.status,
    coalesce(nullif(btrim(p_notes),''),p_status||' manual transfer'||CASE WHEN nullif(btrim(p_reference),'') IS NULL THEN '' ELSE ' · '||btrim(p_reference) END));
  RETURN jsonb_build_object('payout',to_jsonb(p),'transaction',to_jsonb(t));
END;
$function$
;
CREATE OR REPLACE FUNCTION public.get_manual_payout_summary()
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'pending',coalesce(sum(amount) FILTER (WHERE status='pending'),0),
    'paid',coalesce(sum(amount) FILTER (WHERE status='paid'),0),
    'failed',coalesce(sum(amount) FILTER (WHERE status='failed'),0),
    'washerPending',coalesce(sum(amount) FILTER (WHERE status='pending' AND recipient_type='washer'),0),
    'supervisorPending',coalesce(sum(amount) FILTER (WHERE status='pending' AND recipient_type='supervisor'),0),
    'washerPaid',coalesce(sum(amount) FILTER (WHERE status='paid' AND recipient_type='washer'),0),
    'supervisorPaid',coalesce(sum(amount) FILTER (WHERE status='paid' AND recipient_type='supervisor'),0)
  ) FROM public.partner_payouts;
$function$
;
CREATE OR REPLACE FUNCTION public.cancel_manual_partner_payout(p_payout_id uuid, p_actor_id uuid, p_reason text)
 RETURNS partner_payouts
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE p public.partner_payouts%rowtype; v_old_status text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_actor_id AND is_active AND role IN ('accountant','super_admin')) THEN
    RAISE EXCEPTION 'Only an active Admin or Accountant may cancel a payout.' USING errcode='42501';
  END IF;
  IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Add a cancellation reason.' USING errcode='22023'; END IF;
  SELECT * INTO p FROM public.partner_payouts WHERE id=p_payout_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payout not found.' USING errcode='P0002'; END IF;
  IF p.status NOT IN ('pending','failed') THEN RAISE EXCEPTION 'Only unpaid payouts can be cancelled.' USING errcode='55000'; END IF;
  IF EXISTS (SELECT 1 FROM public.payout_transactions WHERE payout_id=p.id AND status='successful') THEN RAISE EXCEPTION 'A payout with a successful transaction cannot be cancelled.' USING errcode='55000'; END IF;
  v_old_status := p.status;
  UPDATE public.partner_payouts SET status='cancelled',updated_at=now() WHERE id=p.id RETURNING * INTO p;
  INSERT INTO public.payout_audit_logs(payout_id,admin_id,action,old_status,new_status,remarks)
  VALUES(p.id,p_actor_id,'cancelled',v_old_status,'cancelled',btrim(p_reason));
  RETURN p;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.approve_partner_payout_booking(p_booking_id uuid, p_actor_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE b public.bookings%rowtype; v_existing public.partner_payout_approvals%rowtype; v_count integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_actor_id AND is_active AND role IN ('accountant','super_admin')) THEN
    RAISE EXCEPTION 'Only an active Admin or Accountant may approve partner payouts.' USING errcode='42501';
  END IF;
  IF p_notes IS NOT NULL AND char_length(p_notes)>1000 THEN RAISE EXCEPTION 'Approval note is too long.' USING errcode='22023'; END IF;
  SELECT * INTO b FROM public.bookings WHERE id=p_booking_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found.' USING errcode='P0002'; END IF;
  IF b.payment_hold_at IS NOT NULL OR b.status::text NOT IN ('customer_confirmed','payment_completed','closed')
    OR b.service_validated_at IS NULL OR b.customer_confirmed_at IS NULL
    OR NOT EXISTS (SELECT 1 FROM public.payments p WHERE p.booking_id=b.id AND p.status='paid' AND p.amount>=b.total_amount
      AND lower(coalesce(p.payment_method::text,'')) NOT IN ('cod','cash'))
    OR EXISTS (SELECT 1 FROM public.booking_service_disputes d WHERE d.booking_id=b.id AND d.status='open') THEN
    RAISE EXCEPTION 'Both confirmations, validated service, captured payment, and clear dispute/hold status are required.' USING errcode='55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.washer_earnings e JOIN public.washers w ON w.id=e.washer_id
    JOIN public.profiles partner ON partner.id=w.user_id AND partner.role='washer' AND partner.is_active
    WHERE e.booking_id=b.id AND e.status='pending' AND e.washer_amount>0 AND w.is_active AND w.is_verified) THEN
    RAISE EXCEPTION 'No eligible washer earning is available for this booking.' USING errcode='55000';
  END IF;
  INSERT INTO public.partner_payout_approvals(booking_id,approved_by,notes) VALUES(b.id,p_actor_id,nullif(btrim(p_notes),''))
    ON CONFLICT (booking_id) DO NOTHING;
  SELECT * INTO v_existing FROM public.partner_payout_approvals WHERE booking_id=b.id;
  PERFORM public.sync_manual_partner_payouts(b.id);
  SELECT count(*) INTO v_count FROM public.partner_payouts WHERE booking_id=b.id;
  IF v_existing.approved_by=p_actor_id THEN
    INSERT INTO public.payout_audit_logs(payout_id,admin_id,action,old_status,new_status,remarks)
    SELECT payout.id,p_actor_id,'admin_approved',NULL,payout.status,coalesce(nullif(btrim(p_notes),''),'Admin approved eligible booking for manual payout.')
    FROM public.partner_payouts payout WHERE payout.booking_id=b.id
      AND NOT EXISTS (SELECT 1 FROM public.payout_audit_logs log WHERE log.payout_id=payout.id AND log.action='admin_approved');
  END IF;
  RETURN jsonb_build_object('booking_id',b.id,'approved_by',v_existing.approved_by,'approved_at',v_existing.approved_at,'payout_count',v_count);
END;
$function$
;
SET check_function_bodies = on;
SET check_function_bodies = on;
SET check_function_bodies = on;
SET check_function_bodies = on;
COMMIT;
