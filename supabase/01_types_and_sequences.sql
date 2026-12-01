-- WashNow canonical schema section. Run in the numbered order from README.md.
BEGIN;
-- Canonical WashNow Supabase schema, generated from the final application contract.
-- New empty Supabase projects only. Never run against an existing database.
SET search_path = public, extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
-- Custom enum types
CREATE TYPE public."assignment_status" AS ENUM ('pending', 'accepted', 'rejected', 'expired', 'cancelled');
CREATE TYPE public."booking_status" AS ENUM ('pending', 'confirmed', 'finding_washer', 'washer_assigned', 'washer_on_the_way', 'washer_arrived', 'otp_verified', 'service_started', 'service_completed', 'customer_confirmed', 'payment_completed', 'closed', 'cancelled', 'refund_requested', 'refunded', 'disputed', 'support_escalated', 'expired');
CREATE TYPE public."extra_charge_status" AS ENUM ('pending', 'approved', 'rejected', 'customer_approved', 'customer_rejected', 'cancelled');
CREATE TYPE public."payment_method" AS ENUM ('online', 'cod');
CREATE TYPE public."payment_status" AS ENUM ('pending', 'created', 'paid', 'failed', 'refunded');
CREATE TYPE public."user_role" AS ENUM ('customer', 'washer', 'supervisor', 'support', 'accountant', 'sub_admin', 'super_admin');
CREATE TYPE public."washer_status" AS ENUM ('offline', 'available', 'busy');

-- Sequences
CREATE SEQUENCE public."booking_number_seq" AS bigint INCREMENT BY 1 MINVALUE 10001 MAXVALUE 9223372036854775807 START WITH 10001 CACHE 1 NO CYCLE;

-- Booking number default dependency
CREATE OR REPLACE FUNCTION public.next_booking_number()
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE n text := nextval('public.booking_number_seq')::text;
BEGIN
 RETURN 'CW-' || to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYY') || '-' || lpad(n,greatest(6,length(n)),'0');
END $function$
;

COMMIT;
