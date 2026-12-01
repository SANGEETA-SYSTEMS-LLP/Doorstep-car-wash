-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
CREATE TABLE public."customer_addresses" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "customer_id" uuid NOT NULL,
  "label" text DEFAULT 'Home'::text NOT NULL,
  "address_line" text NOT NULL,
  "society_id" uuid,
  "tower" text,
  "flat_number" text,
  "landmark" text,
  "city" text,
  "state" text,
  "postal_code" text,
  "latitude" double precision,
  "longitude" double precision,
  "is_default" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."customer_addresses" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."customer_notifications" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "customer_id" uuid NOT NULL,
  "booking_id" uuid,
  "booking_number" text,
  "event_type" text NOT NULL,
  "title" text NOT NULL,
  "message" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "read_at" timestamp with time zone
);
ALTER TABLE public."customer_notifications" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."customers" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "date_of_birth" date,
  "gender" text,
  "preferred_language" text DEFAULT 'English'::text,
  "total_bookings" integer DEFAULT 0 NOT NULL,
  "total_spent" numeric(12,2) DEFAULT 0 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."customers" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."notifications" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "title" text NOT NULL,
  "message" text NOT NULL,
  "type" text,
  "reference_id" uuid,
  "is_read" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."notifications" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."profiles" (
  "id" uuid NOT NULL,
  "full_name" text,
  "phone" text,
  "avatar_url" text,
  "role" user_role DEFAULT 'customer'::user_role NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."profiles" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."service_checklist_items" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "service_id" uuid NOT NULL,
  "title" text NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."service_checklist_items" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."service_packages" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "service_id" uuid NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "vehicle_type" text NOT NULL,
  "price" numeric(12,2) NOT NULL,
  "duration_minutes" integer DEFAULT 60 NOT NULL,
  "washer_commission_percent" numeric(5,2) DEFAULT 70 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "supervisor_commission_percent" numeric(5,2) DEFAULT 0 NOT NULL
);
ALTER TABLE public."service_packages" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."service_zones" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "society_id" uuid,
  "latitude" double precision NOT NULL,
  "longitude" double precision NOT NULL,
  "radius_km" numeric(8,2) DEFAULT 5 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."service_zones" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."services" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "image_url" text,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."services" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."societies" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "formatted_address" text NOT NULL,
  "place_id" text,
  "area" text,
  "city" text,
  "state" text,
  "postal_code" text,
  "latitude" double precision NOT NULL,
  "longitude" double precision NOT NULL,
  "service_radius_km" numeric(8,2) DEFAULT 5 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."societies" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."society_towers" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "society_id" uuid NOT NULL,
  "name" text NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."society_towers" ENABLE ROW LEVEL SECURITY;
COMMIT;
