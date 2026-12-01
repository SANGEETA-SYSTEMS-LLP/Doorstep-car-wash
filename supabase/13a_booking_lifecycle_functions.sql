-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
SET check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.log_booking_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    -- Booking created
    IF TG_OP = 'INSERT' THEN

        INSERT INTO public.booking_status_history (
            booking_id,
            status,
            changed_by,
            notes
        )
        VALUES (
            NEW.id,
            NEW.status,
            auth.uid(),
            'Booking created'
        );


    -- Existing booking status changed
    ELSIF TG_OP = 'UPDATE'
       AND OLD.status IS DISTINCT FROM NEW.status
    THEN

        INSERT INTO public.booking_status_history (
            booking_id,
            status,
            changed_by,
            notes
        )
        VALUES (
            NEW.id,
            NEW.status,
            auth.uid(),
            'Booking status changed from '
            || OLD.status::TEXT
            || ' to '
            || NEW.status::TEXT
        );

    END IF;


    RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.respond_extra_charge(p_request_id uuid, p_booking_id uuid, p_customer_user_id uuid, p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_customer_id uuid;
  v_request public.extra_charge_requests%rowtype;
  v_booking public.bookings%rowtype;
  v_extra numeric;
  v_total numeric;
begin
  if p_action not in ('approve', 'reject') then
    raise exception 'Invalid action.' using errcode = '22023';
  end if;

  select id into v_customer_id
    from public.customers
   where user_id = p_customer_user_id;
  if not found then
    raise exception 'Customer profile not found.' using errcode = '42501';
  end if;

  select * into v_request
    from public.extra_charge_requests
   where id = p_request_id
   for update;
  if not found then
    raise exception 'Extra charge request not found.' using errcode = 'P0002';
  end if;

  select * into v_booking
    from public.bookings
   where id = v_request.booking_id
   for update;
  if not found or v_booking.customer_id <> v_customer_id then
    raise exception 'Booking not found.' using errcode = '42501';
  end if;

  if v_request.booking_id <> p_booking_id then
    raise exception 'Extra charge request does not belong to this booking.' using errcode = '42501';
  end if;

  if v_request.status is distinct from 'approved' then
    raise exception 'Extra charge is no longer awaiting customer approval.' using errcode = '40001';
  end if;

  if p_action = 'reject' then
    update public.extra_charge_requests
       set status = 'customer_rejected',
           customer_responded_at = now(),
           updated_at = now()
     where id = p_request_id
     returning * into v_request;
    return jsonb_build_object('approved', false, 'request', to_jsonb(v_request));
  end if;

  if v_request.requested_amount is null or v_request.requested_amount <= 0 then
    raise exception 'Extra charge amount is invalid.' using errcode = '22023';
  end if;

  update public.bookings
     set extra_charge = coalesce(extra_charge, 0) + v_request.requested_amount,
         total_amount = coalesce(total_amount, 0) + v_request.requested_amount,
         updated_at = now()
   where id = v_booking.id
   returning extra_charge, total_amount into v_extra, v_total;

  update public.extra_charge_requests
     set status = 'customer_approved',
         customer_responded_at = now(),
         updated_at = now()
   where id = p_request_id
   returning * into v_request;

  return jsonb_build_object(
    'approved', true,
    'extraCharge', v_extra,
    'totalAmount', v_total,
    'request', to_jsonb(v_request)
  );
end;
$function$
;
SET check_function_bodies = on;
COMMIT;
