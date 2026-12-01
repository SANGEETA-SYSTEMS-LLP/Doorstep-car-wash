-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
CREATE TABLE public."booking_assignments" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL,
  "washer_id" uuid NOT NULL,
  "status" assignment_status DEFAULT 'pending'::assignment_status NOT NULL,
  "distance_km" numeric(8,2),
  "attempt_number" integer DEFAULT 1 NOT NULL,
  "rejection_reason" text,
  "offered_at" timestamp with time zone DEFAULT now() NOT NULL,
  "responded_at" timestamp with time zone,
  "expires_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."booking_assignments" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."booking_cancellations" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL,
  "customer_id" uuid NOT NULL,
  "payment_id" uuid,
  "refund_amount_paise" bigint DEFAULT 0 NOT NULL,
  "platform_fee_paise" bigint DEFAULT 0 NOT NULL,
  "status" text NOT NULL,
  "provider_refund_id" text,
  "provider_status" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."booking_cancellations" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."booking_finance_eligibility_events" (
  "booking_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."booking_finance_eligibility_events" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."booking_invoices" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL,
  "invoice_number" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "snapshot" jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."booking_invoices" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."booking_payment_hold_events" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL,
  "actor_id" uuid NOT NULL,
  "action" text NOT NULL,
  "reason" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."booking_payment_hold_events" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."booking_service_checklist" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL,
  "checklist_item_id" uuid NOT NULL,
  "completed" boolean DEFAULT false NOT NULL,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."booking_service_checklist" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."booking_service_disputes" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL,
  "customer_id" uuid NOT NULL,
  "reason" text NOT NULL,
  "status" text DEFAULT 'open'::text NOT NULL,
  "resolution_note" text,
  "resolved_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "resolved_at" timestamp with time zone
);
ALTER TABLE public."booking_service_disputes" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."booking_service_photos" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL,
  "photo_type" text NOT NULL,
  "photo_url" text NOT NULL,
  "uploaded_by" uuid,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "washer_id" uuid
);
ALTER TABLE public."booking_service_photos" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."booking_status_history" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL,
  "status" booking_status NOT NULL,
  "changed_by" uuid,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."booking_status_history" ENABLE ROW LEVEL SECURITY;
COMMIT;
