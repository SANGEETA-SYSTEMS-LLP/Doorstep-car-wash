-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
CREATE TABLE public."vehicles" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "customer_id" uuid NOT NULL,
  "vehicle_number" text NOT NULL,
  "vehicle_type" text NOT NULL,
  "brand" text,
  "model" text,
  "colour" text,
  "is_default" boolean DEFAULT false NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "seating_capacity" integer
);
ALTER TABLE public."vehicles" ENABLE ROW LEVEL SECURITY;
COMMIT;
