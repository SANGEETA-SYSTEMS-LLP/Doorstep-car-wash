-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
CREATE TABLE public."customer_refund_accounts" (
  "customer_id" uuid NOT NULL,
  "destination_encrypted" text NOT NULL,
  "account_label" text NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."customer_refund_accounts" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."finance_operations" (
  "id" uuid NOT NULL,
  "kind" text NOT NULL,
  "payment_id" uuid,
  "washer_id" uuid,
  "amount_paise" bigint NOT NULL,
  "currency" text DEFAULT 'INR'::text NOT NULL,
  "reason" text NOT NULL,
  "status" text DEFAULT 'reserved'::text NOT NULL,
  "provider_id" text,
  "provider_request" jsonb NOT NULL,
  "provider_status" text,
  "processed_at" timestamp with time zone,
  "created_by" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."finance_operations" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."finance_payout_items" (
  "operation_id" uuid NOT NULL,
  "earning_id" uuid NOT NULL
);
ALTER TABLE public."finance_payout_items" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."invoice_seller_settings" (
  "id" boolean DEFAULT true NOT NULL,
  "business_name" text NOT NULL,
  "business_address" text NOT NULL,
  "updated_by" uuid NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."invoice_seller_settings" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."partner_payout_approvals" (
  "booking_id" uuid NOT NULL,
  "approved_by" uuid NOT NULL,
  "approved_at" timestamp with time zone DEFAULT now() NOT NULL,
  "notes" text
);
ALTER TABLE public."partner_payout_approvals" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."partner_payouts" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL,
  "earning_id" uuid NOT NULL,
  "recipient_id" uuid NOT NULL,
  "recipient_type" text NOT NULL,
  "amount" numeric(12,2) NOT NULL,
  "status" text DEFAULT 'pending'::text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "paid_at" timestamp with time zone,
  "created_by" uuid
);
ALTER TABLE public."partner_payouts" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."payments" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL,
  "customer_id" uuid NOT NULL,
  "amount" numeric(12,2) NOT NULL,
  "payment_method" payment_method NOT NULL,
  "status" payment_status DEFAULT 'pending'::payment_status NOT NULL,
  "provider" text,
  "provider_order_id" text,
  "provider_payment_id" text,
  "provider_signature" text,
  "failure_reason" text,
  "paid_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "provider_method" text
);
ALTER TABLE public."payments" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."payout_audit_logs" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "payout_id" uuid NOT NULL,
  "admin_id" uuid,
  "action" text NOT NULL,
  "old_status" text,
  "new_status" text,
  "remarks" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."payout_audit_logs" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."payout_transactions" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "payout_id" uuid NOT NULL,
  "payment_method" text NOT NULL,
  "transaction_reference" text,
  "amount" numeric(12,2) NOT NULL,
  "payment_date" timestamp with time zone NOT NULL,
  "status" text NOT NULL,
  "notes" text,
  "proof_path" text,
  "recorded_by" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."payout_transactions" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."reviews" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL,
  "customer_id" uuid NOT NULL,
  "washer_id" uuid NOT NULL,
  "rating" integer NOT NULL,
  "comment" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."reviews" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."supervisor_earnings" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL,
  "supervisor_id" uuid,
  "washer_id" uuid NOT NULL,
  "gross_amount" numeric(12,2) NOT NULL,
  "platform_fee_amount" numeric(12,2) DEFAULT 0 NOT NULL,
  "gst_amount" numeric(12,2) DEFAULT 0 NOT NULL,
  "commission_base_amount" numeric(12,2) DEFAULT 0 NOT NULL,
  "supervisor_amount" numeric(12,2) NOT NULL,
  "commission_percent" numeric(5,2) NOT NULL,
  "status" text DEFAULT 'pending'::text NOT NULL,
  "settled_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "payout_operation_id" uuid
);
ALTER TABLE public."supervisor_earnings" ENABLE ROW LEVEL SECURITY;
COMMIT;
