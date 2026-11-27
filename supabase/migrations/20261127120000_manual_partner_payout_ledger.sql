BEGIN;

-- Manual payouts are distinct from customer Razorpay payments. Amounts are
-- copied from the verified per-booking earnings ledgers by the database.
CREATE TABLE IF NOT EXISTS public.partner_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  earning_id uuid NOT NULL UNIQUE,
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  recipient_type text NOT NULL CHECK (recipient_type IN ('washer','supervisor')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CHECK ((status = 'paid') = (paid_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS partner_payouts_status_created_idx ON public.partner_payouts(status,created_at DESC);
CREATE INDEX IF NOT EXISTS partner_payouts_booking_idx ON public.partner_payouts(booking_id);
CREATE INDEX IF NOT EXISTS partner_payouts_recipient_idx ON public.partner_payouts(recipient_type,recipient_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS public.partner_payout_approvals (
  booking_id uuid PRIMARY KEY REFERENCES public.bookings(id) ON DELETE RESTRICT,
  approved_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_at timestamptz NOT NULL DEFAULT now(),
  notes text CHECK (notes IS NULL OR char_length(notes)<=1000)
);
CREATE INDEX IF NOT EXISTS partner_payout_approvals_approved_idx ON public.partner_payout_approvals(approved_at DESC);

CREATE TABLE IF NOT EXISTS public.payout_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_id uuid NOT NULL REFERENCES public.partner_payouts(id) ON DELETE RESTRICT,
  payment_method text NOT NULL CHECK (payment_method IN ('upi','bank_transfer')),
  transaction_reference text CHECK (transaction_reference IS NULL OR char_length(btrim(transaction_reference)) BETWEEN 3 AND 120),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  payment_date timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('successful','failed')),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  proof_path text,
  recorded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS payout_transactions_success_reference_uidx
  ON public.payout_transactions(lower(transaction_reference)) WHERE status = 'successful';
CREATE INDEX IF NOT EXISTS payout_transactions_payout_created_idx ON public.payout_transactions(payout_id,created_at DESC);

CREATE TABLE IF NOT EXISTS public.payout_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_id uuid NOT NULL REFERENCES public.partner_payouts(id) ON DELETE RESTRICT,
  admin_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  old_status text,
  new_status text,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payout_audit_logs_payout_created_idx ON public.payout_audit_logs(payout_id,created_at DESC);

-- Keep the existing optional customer fallback refund destination table in
-- this final migration too, so older projects missing its earlier migration
-- can still install the complete current schema safely.
CREATE TABLE IF NOT EXISTS public.customer_refund_accounts (
  customer_id uuid PRIMARY KEY REFERENCES public.customers(id) ON DELETE CASCADE,
  destination_encrypted text NOT NULL,
  account_label text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.customer_refund_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_refund_accounts FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.customer_refund_accounts TO service_role;

-- Block new records through the retired automated payout ledgers. Existing
-- rows remain available for audit; new transfers must use this manual ledger.
CREATE OR REPLACE FUNCTION public.block_retired_partner_payouts()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
BEGIN
  RAISE EXCEPTION 'Automated partner payouts are disabled. Use the manual partner payout ledger.' USING errcode='55000';
END;
$function$;
DROP TRIGGER IF EXISTS block_legacy_finance_payouts ON public.finance_operations;
CREATE TRIGGER block_legacy_finance_payouts BEFORE INSERT ON public.finance_operations
FOR EACH ROW WHEN (NEW.kind='payout') EXECUTE FUNCTION public.block_retired_partner_payouts();
DROP TRIGGER IF EXISTS block_legacy_supervisor_payouts ON public.supervisor_payout_operations;
CREATE TRIGGER block_legacy_supervisor_payouts BEFORE INSERT ON public.supervisor_payout_operations
FOR EACH ROW EXECUTE FUNCTION public.block_retired_partner_payouts();

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('manual-payout-proofs','manual-payout-proofs',false,5242880,ARRAY['image/jpeg','image/png','application/pdf'])
ON CONFLICT (id) DO UPDATE SET public=false,file_size_limit=5242880,allowed_mime_types=ARRAY['image/jpeg','image/png','application/pdf'];

CREATE OR REPLACE FUNCTION public.sync_manual_partner_payouts(p_booking_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.audit_manual_payout_creation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
BEGIN
  INSERT INTO public.payout_audit_logs(payout_id,action,new_status,remarks)
  VALUES(NEW.id,'created','pending','Automatically generated from verified service earnings.');
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS partner_payouts_audit_creation ON public.partner_payouts;
CREATE TRIGGER partner_payouts_audit_creation AFTER INSERT ON public.partner_payouts
FOR EACH ROW EXECUTE FUNCTION public.audit_manual_payout_creation();

CREATE OR REPLACE FUNCTION public.protect_manual_payout_history()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $function$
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
$function$;
DROP TRIGGER IF EXISTS partner_payouts_immutable ON public.partner_payouts;
CREATE TRIGGER partner_payouts_immutable BEFORE UPDATE OR DELETE ON public.partner_payouts
FOR EACH ROW EXECUTE FUNCTION public.protect_manual_payout_history();
DROP TRIGGER IF EXISTS payout_transactions_immutable ON public.payout_transactions;
CREATE TRIGGER payout_transactions_immutable BEFORE UPDATE OR DELETE ON public.payout_transactions
FOR EACH ROW EXECUTE FUNCTION public.protect_manual_payout_history();
DROP TRIGGER IF EXISTS payout_audit_logs_immutable ON public.payout_audit_logs;
CREATE TRIGGER payout_audit_logs_immutable BEFORE UPDATE OR DELETE ON public.payout_audit_logs
FOR EACH ROW EXECUTE FUNCTION public.protect_manual_payout_history();

CREATE OR REPLACE FUNCTION public.sync_manual_partner_payouts_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
DECLARE v_booking_id uuid;
BEGIN
  v_booking_id := CASE WHEN TG_TABLE_NAME='bookings' THEN NEW.id ELSE NEW.booking_id END;
  PERFORM public.sync_manual_partner_payouts(v_booking_id);
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS partner_payouts_booking_eligibility ON public.bookings;
CREATE TRIGGER partner_payouts_booking_eligibility AFTER UPDATE OF status,customer_confirmed_at,service_validated_at,payment_hold_at ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.sync_manual_partner_payouts_trigger();
DROP TRIGGER IF EXISTS partner_payouts_washer_earning_eligibility ON public.washer_earnings;
CREATE TRIGGER partner_payouts_washer_earning_eligibility AFTER INSERT OR UPDATE OF status,washer_amount ON public.washer_earnings
FOR EACH ROW EXECUTE FUNCTION public.sync_manual_partner_payouts_trigger();
DROP TRIGGER IF EXISTS partner_payouts_supervisor_earning_eligibility ON public.supervisor_earnings;
CREATE TRIGGER partner_payouts_supervisor_earning_eligibility AFTER INSERT OR UPDATE OF status,supervisor_id,supervisor_amount ON public.supervisor_earnings
FOR EACH ROW EXECUTE FUNCTION public.sync_manual_partner_payouts_trigger();
DROP TRIGGER IF EXISTS partner_payouts_payment_eligibility ON public.payments;
CREATE TRIGGER partner_payouts_payment_eligibility AFTER INSERT OR UPDATE OF status,amount ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.sync_manual_partner_payouts_trigger();
CREATE OR REPLACE FUNCTION public.sync_manual_partner_payouts_after_legacy_release()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
BEGIN
  PERFORM public.sync_manual_partner_payouts(earning.booking_id)
    FROM public.washer_earnings earning WHERE earning.id=OLD.earning_id;
  RETURN OLD;
END;
$function$;
DROP TRIGGER IF EXISTS partner_payouts_after_legacy_release ON public.finance_payout_items;
CREATE TRIGGER partner_payouts_after_legacy_release AFTER DELETE ON public.finance_payout_items
FOR EACH ROW EXECUTE FUNCTION public.sync_manual_partner_payouts_after_legacy_release();

CREATE OR REPLACE FUNCTION public.record_manual_payout_transaction(
  p_payout_id uuid,p_actor_id uuid,p_payment_method text,p_reference text,p_amount numeric,
  p_payment_date timestamptz,p_status text,p_notes text DEFAULT NULL,p_proof_path text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.get_manual_payout_summary()
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
  SELECT jsonb_build_object(
    'pending',coalesce(sum(amount) FILTER (WHERE status='pending'),0),
    'paid',coalesce(sum(amount) FILTER (WHERE status='paid'),0),
    'failed',coalesce(sum(amount) FILTER (WHERE status='failed'),0),
    'washerPending',coalesce(sum(amount) FILTER (WHERE status='pending' AND recipient_type='washer'),0),
    'supervisorPending',coalesce(sum(amount) FILTER (WHERE status='pending' AND recipient_type='supervisor'),0),
    'washerPaid',coalesce(sum(amount) FILTER (WHERE status='paid' AND recipient_type='washer'),0),
    'supervisorPaid',coalesce(sum(amount) FILTER (WHERE status='paid' AND recipient_type='supervisor'),0)
  ) FROM public.partner_payouts;
$function$;
CREATE OR REPLACE FUNCTION public.cancel_manual_partner_payout(p_payout_id uuid,p_actor_id uuid,p_reason text)
RETURNS public.partner_payouts LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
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
$function$;
CREATE OR REPLACE FUNCTION public.approve_partner_payout_booking(p_booking_id uuid,p_actor_id uuid,p_notes text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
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
$function$;
REVOKE ALL ON FUNCTION public.sync_manual_partner_payouts(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.block_retired_partner_payouts() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.record_manual_payout_transaction(uuid,uuid,text,text,numeric,timestamptz,text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.get_manual_payout_summary() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.cancel_manual_partner_payout(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.approve_partner_payout_booking(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sync_manual_partner_payouts(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_manual_payout_transaction(uuid,uuid,text,text,numeric,timestamptz,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_manual_payout_summary() TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_manual_partner_payout(uuid,uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.approve_partner_payout_booking(uuid,uuid,text) TO service_role;

ALTER TABLE public.partner_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_payout_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_payouts,public.partner_payout_approvals,public.payout_transactions,public.payout_audit_logs FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.partner_payouts,public.partner_payout_approvals,public.payout_transactions,public.payout_audit_logs TO service_role;

-- Backfill already eligible, verified earning rows without creating duplicates.
DO $backfill$
DECLARE v_id uuid;
BEGIN
  FOR v_id IN
    SELECT DISTINCT b.id FROM public.bookings b
    JOIN public.payments p ON p.booking_id=b.id AND p.status='paid' AND p.amount>=b.total_amount
    WHERE b.payment_hold_at IS NULL AND b.customer_confirmed_at IS NOT NULL AND b.service_validated_at IS NOT NULL
      AND b.status::text IN ('customer_confirmed','payment_completed','closed')
      AND NOT EXISTS (SELECT 1 FROM public.booking_service_disputes d WHERE d.booking_id=b.id AND d.status='open')
      AND (EXISTS (SELECT 1 FROM public.washer_earnings e WHERE e.booking_id=b.id AND e.status='pending')
        OR EXISTS (SELECT 1 FROM public.supervisor_earnings se WHERE se.booking_id=b.id AND se.status='pending'))
  LOOP PERFORM public.sync_manual_partner_payouts(v_id); END LOOP;
END;
$backfill$;
NOTIFY pgrst,'reload schema';
COMMIT;
