-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
CREATE TABLE public."bookings" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_number" text DEFAULT next_booking_number() NOT NULL,
  "customer_id" uuid NOT NULL,
  "address_id" uuid,
  "vehicle_id" uuid NOT NULL,
  "package_id" uuid NOT NULL,
  "assigned_washer_id" uuid,
  "scheduled_date" date NOT NULL,
  "scheduled_start_time" time without time zone NOT NULL,
  "status" booking_status DEFAULT 'pending'::booking_status NOT NULL,
  "base_amount" numeric(12,2) NOT NULL,
  "additional_amount" numeric(12,2) DEFAULT 0 NOT NULL,
  "extra_charge" numeric(12,2) DEFAULT 0 NOT NULL,
  "discount_amount" numeric(12,2) DEFAULT 0 NOT NULL,
  "tax_amount" numeric(12,2) DEFAULT 0 NOT NULL,
  "total_amount" numeric(12,2) NOT NULL,
  "requires_supervisor" boolean DEFAULT false NOT NULL,
  "service_otp" text,
  "customer_notes" text,
  "cancellation_reason" text,
  "service_started_at" timestamp with time zone,
  "service_completed_at" timestamp with time zone,
  "customer_confirmed_at" timestamp with time zone,
  "closed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "flat_number" text,
  "landmark" text,
  "latitude" double precision,
  "longitude" double precision,
  "payment_method" text,
  "platform_fee" numeric(10,2) DEFAULT 0 NOT NULL,
  "scheduled_time" time without time zone,
  "service_address" text,
  "service_amount" numeric(10,2) DEFAULT 0 NOT NULL,
  "tower" text,
  "service_otp_hash" text,
  "service_otp_expires_at" timestamp with time zone,
  "washer_arrived_at" timestamp with time zone,
  "otp_verified_at" timestamp with time zone,
  "service_validated_at" timestamp with time zone,
  "service_validated_by" uuid,
  "service_validated_role" text,
  "completed_at" timestamp with time zone,
  "customer_hidden_at" timestamp with time zone,
  "promo_code" text,
  "customer_rejected_at" timestamp with time zone,
  "payment_hold_at" timestamp with time zone,
  "payment_hold_reason" text,
  "payment_hold_by" uuid,
  "washer_commission_percent_snapshot" numeric(5,2),
  "supervisor_commission_percent_snapshot" numeric(5,2)
);
ALTER TABLE public."bookings" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."extra_charge_requests" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL,
  "washer_id" uuid NOT NULL,
  "reason" text NOT NULL,
  "requested_amount" numeric(12,2) NOT NULL,
  "status" extra_charge_status DEFAULT 'pending'::extra_charge_status NOT NULL,
  "supervisor_id" uuid,
  "supervisor_note" text,
  "customer_note" text,
  "reviewed_at" timestamp with time zone,
  "customer_responded_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."extra_charge_requests" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."service_failure_reports" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL,
  "payment_id" uuid NOT NULL,
  "washer_id" uuid NOT NULL,
  "reason" text NOT NULL,
  "status" text DEFAULT 'pending_review'::text NOT NULL,
  "reported_by" uuid NOT NULL,
  "reviewed_by" uuid,
  "finance_operation_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."service_failure_reports" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."support_tickets" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "ticket_number" text DEFAULT ('SUP-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 10))) NOT NULL,
  "created_by" uuid NOT NULL,
  "booking_id" uuid,
  "issue_type" text NOT NULL,
  "subject" text NOT NULL,
  "description" text NOT NULL,
  "status" text DEFAULT 'open'::text NOT NULL,
  "priority" text DEFAULT 'normal'::text NOT NULL,
  "assigned_to" uuid,
  "resolution_note" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "resolved_at" timestamp with time zone
);
ALTER TABLE public."support_tickets" ENABLE ROW LEVEL SECURITY;
COMMIT;
