-- Run after all numbered schema sections and seed.sql. Read-only assertions.
DO $$
DECLARE item text;
BEGIN
 FOREACH item IN ARRAY ARRAY['profiles','customers','customer_addresses','vehicles','services','service_packages','washers','bookings','payments','support_tickets','service_failure_reports','customer_refund_accounts'] LOOP
  IF to_regclass('public.' || item) IS NULL THEN RAISE EXCEPTION 'Missing required table: %',item; END IF;
 END LOOP;
 FOREACH item IN ARRAY ARRAY[
  'profiles','customers','customer_addresses','vehicles','washers','washer_locations',
  'washer_availability','washer_skills','bookings','booking_assignments',
  'booking_status_history','booking_service_photos','booking_service_checklist',
  'payments','washer_earnings','washer_settlements','extra_charge_requests','reviews',
  'notifications','customer_notifications','support_tickets','finance_operations',
  'finance_payout_items','washer_payout_accounts','booking_invoices',
  'service_failure_reports','customer_refund_accounts','supervisor_service_areas',
  'supervisor_earnings','supervisor_payout_accounts','supervisor_payout_operations',
  'booking_cancellations','partner_payouts','partner_payout_approvals','payout_transactions','payout_audit_logs'
 ] LOOP
  IF to_regclass('public.' || item) IS NOT NULL AND NOT (
   SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('public.' || item)
  ) THEN
   RAISE EXCEPTION 'Row-level security is disabled on sensitive table: %',item;
  END IF;
 END LOOP;
 IF has_table_privilege('authenticated','public.profiles','UPDATE') THEN RAISE EXCEPTION 'Unsafe browser profile update grant'; END IF;
 IF has_table_privilege('authenticated','public.bookings','INSERT') THEN RAISE EXCEPTION 'Unsafe browser booking insert grant'; END IF;
 IF has_table_privilege('authenticated','public.payments','UPDATE') THEN RAISE EXCEPTION 'Unsafe browser payment update grant'; END IF;
 IF NOT has_table_privilege('service_role','public.payments','INSERT') THEN RAISE EXCEPTION 'Missing service_role INSERT on payments required by payment reservation'; END IF;
 IF NOT has_column_privilege('service_role','public.payments','provider_order_id','UPDATE') THEN RAISE EXCEPTION 'Missing service_role provider_order_id UPDATE grant required by payment checkout'; END IF;
 IF NOT has_column_privilege('service_role','public.payments','status','UPDATE') OR NOT has_column_privilege('service_role','public.payments','updated_at','UPDATE') THEN RAISE EXCEPTION 'Missing service_role payment reservation UPDATE grants'; END IF;
 IF NOT has_function_privilege('service_role','public.reserve_razorpay_payment_order(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Missing service_role EXECUTE on payment reservation RPC'; END IF;
 IF NOT has_table_privilege('service_role','public.customer_notifications','SELECT') THEN RAISE EXCEPTION 'Missing service_role SELECT on customer_notifications'; END IF;
 IF NOT has_column_privilege('service_role','public.customer_notifications','read_at','UPDATE') THEN RAISE EXCEPTION 'Missing service_role read_at UPDATE on customer_notifications'; END IF;
 IF NOT has_table_privilege('service_role','public.customers','SELECT') THEN RAISE EXCEPTION 'Missing service_role SELECT on customers required by customer notification lookup'; END IF;
 IF pg_get_function_result('public.accept_booking_assignment(uuid)'::regprocedure) <> 'jsonb' THEN RAISE EXCEPTION 'Incorrect assignment RPC return type'; END IF;
 IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND tgname='on_auth_user_created') THEN RAISE EXCEPTION 'Duplicate legacy auth trigger remains'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND tgname='create_profile_for_new_auth_user' AND tgenabled <> 'D') THEN RAISE EXCEPTION 'Signup provisioning trigger missing'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.finance_operations'::regclass AND tgname='block_legacy_finance_payouts' AND tgenabled <> 'D') THEN RAISE EXCEPTION 'Legacy automated washer payouts are not blocked'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.supervisor_payout_operations'::regclass AND tgname='block_legacy_supervisor_payouts' AND tgenabled <> 'D') THEN RAISE EXCEPTION 'Legacy automated supervisor payouts are not blocked'; END IF;
END;
$$;
SELECT 'Required installation checks passed' AS result;
