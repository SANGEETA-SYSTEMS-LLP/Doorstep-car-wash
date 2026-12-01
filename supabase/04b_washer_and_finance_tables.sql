-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
CREATE TABLE public."supervisor_payout_accounts" (
  "supervisor_id" uuid NOT NULL,
  "fund_account_id" text,
  "destination_encrypted" text,
  "account_label" text NOT NULL,
  "updated_by" uuid,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."supervisor_payout_accounts" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."supervisor_payout_operations" (
  "id" uuid NOT NULL,
  "supervisor_id" uuid NOT NULL,
  "amount_paise" bigint NOT NULL,
  "currency" text DEFAULT 'INR'::text NOT NULL,
  "reason" text NOT NULL,
  "status" text DEFAULT 'reserved'::text NOT NULL,
  "provider_id" text,
  "provider_status" text,
  "provider_request" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_by" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "processed_at" timestamp with time zone
);
ALTER TABLE public."supervisor_payout_operations" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."supervisor_service_areas" (
  "supervisor_id" uuid NOT NULL,
  "address" text NOT NULL,
  "latitude" double precision NOT NULL,
  "longitude" double precision NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."supervisor_service_areas" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."washer_availability" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "washer_id" uuid NOT NULL,
  "day_of_week" integer NOT NULL,
  "start_time" time without time zone NOT NULL,
  "end_time" time without time zone NOT NULL,
  "is_available" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."washer_availability" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."washer_earnings" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "washer_id" uuid NOT NULL,
  "booking_id" uuid NOT NULL,
  "gross_amount" numeric(12,2) NOT NULL,
  "platform_commission" numeric(12,2) DEFAULT 0 NOT NULL,
  "washer_amount" numeric(12,2) NOT NULL,
  "status" text DEFAULT 'pending'::text NOT NULL,
  "settled_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "supervisor_amount" numeric(12,2) DEFAULT 0 NOT NULL
);
ALTER TABLE public."washer_earnings" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."washer_locations" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "washer_id" uuid NOT NULL,
  "latitude" double precision NOT NULL,
  "longitude" double precision NOT NULL,
  "heading" double precision,
  "speed" double precision,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "service_latitude" double precision,
  "service_longitude" double precision
);
ALTER TABLE public."washer_locations" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."washer_payout_accounts" (
  "washer_id" uuid NOT NULL,
  "fund_account_id" text,
  "account_label" text NOT NULL,
  "updated_by" uuid NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "destination_encrypted" text
);
ALTER TABLE public."washer_payout_accounts" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."washer_settlements" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "washer_id" uuid NOT NULL,
  "amount" numeric(12,2) NOT NULL,
  "status" text DEFAULT 'pending'::text NOT NULL,
  "payment_reference" text,
  "processed_by" uuid,
  "processed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."washer_settlements" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."washer_skills" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "washer_id" uuid NOT NULL,
  "service_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."washer_skills" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."washers" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "supervisor_id" uuid,
  "current_address" text,
  "status" washer_status DEFAULT 'offline'::washer_status NOT NULL,
  "service_radius_km" numeric(8,2) DEFAULT 5 NOT NULL,
  "rating" numeric(3,2) DEFAULT 0 NOT NULL,
  "jobs_completed" integer DEFAULT 0 NOT NULL,
  "cancellation_rate" numeric(5,2) DEFAULT 0 NOT NULL,
  "total_earnings" numeric(12,2) DEFAULT 0 NOT NULL,
  "pending_settlement" numeric(12,2) DEFAULT 0 NOT NULL,
  "is_verified" boolean DEFAULT false NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."washers" ENABLE ROW LEVEL SECURITY;
COMMIT;
