-- Store each included monthly-plan wash as a dated visit while keeping the
-- existing parent booking and one-time payment flow intact.
BEGIN;

CREATE TABLE IF NOT EXISTS public.monthly_wash_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  wash_number integer NOT NULL CHECK (wash_number > 0),
  scheduled_date date NOT NULL,
  scheduled_start_time time NOT NULL,
  status text NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('pending_payment','pending_assignment','assigned','accepted','washer_on_the_way','arrived','service_started','washing_complete','completed','cancelled')),
  assigned_washer_id uuid REFERENCES public.washers(id) ON DELETE SET NULL,
  customer_confirmed_at timestamptz NOT NULL DEFAULT now(),
  assigned_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, wash_number)
);

ALTER TABLE public.monthly_wash_schedules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.monthly_wash_schedules FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.monthly_wash_schedules TO service_role;
GRANT INSERT ON TABLE public.customer_notifications TO service_role;
CREATE INDEX IF NOT EXISTS monthly_wash_schedules_date_status_idx
  ON public.monthly_wash_schedules (scheduled_date, status);
CREATE INDEX IF NOT EXISTS monthly_wash_schedules_washer_date_idx
  ON public.monthly_wash_schedules (assigned_washer_id, scheduled_date);

COMMIT;
