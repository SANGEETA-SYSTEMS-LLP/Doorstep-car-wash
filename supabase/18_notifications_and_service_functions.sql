-- WashNow schema section. Run in the order listed in README.md.
BEGIN;
SET check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.create_customer_booking_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  notification_title text;
  notification_message text;
  notification_type text;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;

  notification_type := coalesce(new.status::text, 'booking_update');
  notification_title := case new.status::text
    when 'pending' then 'Booking received'
    when 'payment_completed' then 'Payment confirmed'
    when 'finding_washer' then 'Finding your washer'
    when 'washer_assigned' then 'Washer assigned'
    when 'washer_on_the_way' then 'Washer on the way'
    when 'washer_arrived' then 'Washer has arrived'
    when 'otp_verified' then 'Service verified'
    when 'service_started' then 'Service started'
    when 'service_completed' then 'Service completed'
    when 'completed' then 'Booking complete'
    when 'customer_approved' then 'Extra charge approved'
    when 'customer_rejected' then 'Extra charge declined'
    when 'customer_confirmed' then 'Booking complete'
    when 'rejected' then 'Booking update'
    when 'expired' then 'Booking update'
    when 'cancelled' then 'Booking cancelled'
    when 'payment_failed' then 'Payment unsuccessful'
    else 'Booking update'
  end;

  notification_message := case new.status::text
    when 'pending' then 'Your booking has been received. We will keep you updated.'
    when 'payment_completed' then 'Your payment was successful.'
    when 'finding_washer' then 'We are finding a washer for your booking.'
    when 'washer_assigned' then 'A washer has been assigned to your booking.'
    when 'washer_on_the_way' then 'Your washer is on the way to your location.'
    when 'washer_arrived' then 'Your washer has arrived at your location.'
    when 'otp_verified' then 'Your service verification is complete.'
    when 'service_started' then 'Your car wash service has started.'
    when 'service_completed' then 'Your service is complete and awaiting final review.'
    when 'completed' then 'Your booking is complete. Thank you!'
    when 'customer_approved' then 'You approved the additional service charge.'
    when 'customer_rejected' then 'You declined the additional service charge.'
    when 'customer_confirmed' then 'Your booking is complete. Thank you!'
    when 'rejected' then 'We could not assign a washer to this booking. Please check your booking for details.'
    when 'expired' then 'The washer assignment window expired. Please check your booking for the latest update.'
    when 'cancelled' then 'Your booking has been cancelled.'
    when 'payment_failed' then 'Your payment could not be completed. Please review your booking.'
    else 'Your booking status changed to ' ||
      replace(coalesce(new.status::text, 'updated'), '_', ' ') || '.'
  end;

  insert into public.customer_notifications (
    customer_id,
    booking_id,
    booking_number,
    event_type,
    title,
    message
  )
  values (
    new.customer_id,
    new.id,
    new.booking_number,
    notification_type,
    notification_title,
    case
      when new.booking_number is not null
        then 'Booking ' || new.booking_number || ': ' || notification_message
      else notification_message
    end
  );

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.hash_service_otp(p_otp text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE crypto_schema text; result text;
BEGIN
 IF p_otp IS NULL OR p_otp !~ '^[0-9]{6}$' THEN RAISE EXCEPTION 'A six-digit OTP is required'; END IF;
 SELECT n.nspname INTO crypto_schema FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='pgcrypto';
 IF crypto_schema IS NULL THEN RAISE EXCEPTION 'pgcrypto extension is required'; END IF;
 EXECUTE format('SELECT %I.crypt($1, %I.gen_salt(''bf'', 10))',crypto_schema,crypto_schema) INTO result USING p_otp;
 RETURN result;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.verify_service_otp_hash(p_otp text, p_hash text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE crypto_schema text; result boolean;
BEGIN
 IF p_otp IS NULL OR p_otp !~ '^[0-9]{6}$' OR p_hash IS NULL OR length(p_hash) <> 60 THEN RETURN false; END IF;
 SELECT n.nspname INTO crypto_schema FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='pgcrypto';
 IF crypto_schema IS NULL THEN RAISE EXCEPTION 'pgcrypto extension is required'; END IF;
 EXECUTE format('SELECT %I.crypt($1,$2) = $2',crypto_schema) INTO result USING p_otp,p_hash;
 RETURN result;
END;
$function$
;
SET check_function_bodies = on;
COMMIT;
