-- Add a per-visit washer workflow and photo records for monthly plan washes.
BEGIN;

ALTER TABLE public.monthly_wash_schedules
  DROP CONSTRAINT IF EXISTS monthly_wash_schedules_status_check;
ALTER TABLE public.monthly_wash_schedules
  ADD CONSTRAINT monthly_wash_schedules_status_check
  CHECK (status IN (
    'pending_payment', 'pending_assignment', 'assigned', 'accepted',
    'washer_on_the_way', 'arrived', 'service_started', 'washing_complete',
    'completed', 'cancelled'
  ));
ALTER TABLE public.monthly_wash_schedules
  ADD COLUMN IF NOT EXISTS washer_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS washer_arrived_at timestamptz,
  ADD COLUMN IF NOT EXISTS service_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS washing_completed_at timestamptz;
ALTER TABLE public.monthly_wash_schedules
  ADD COLUMN IF NOT EXISTS review_skipped_at timestamptz;

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS monthly_schedule_id uuid
    REFERENCES public.monthly_wash_schedules(id) ON DELETE CASCADE;

DROP INDEX IF EXISTS public.reviews_one_per_booking_idx;
CREATE UNIQUE INDEX IF NOT EXISTS reviews_one_per_booking_idx
  ON public.reviews (booking_id)
  WHERE monthly_schedule_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS reviews_one_per_monthly_visit_idx
  ON public.reviews (monthly_schedule_id)
  WHERE monthly_schedule_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.monthly_wash_service_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id uuid NOT NULL REFERENCES public.monthly_wash_schedules(id) ON DELETE CASCADE,
  photo_type text NOT NULL CHECK (photo_type IN ('before', 'after')),
  photo_url text NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.monthly_wash_service_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.monthly_wash_service_photos FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.monthly_wash_service_photos TO service_role;
CREATE INDEX IF NOT EXISTS monthly_wash_service_photos_schedule_type_idx
  ON public.monthly_wash_service_photos (schedule_id, photo_type, created_at);

COMMIT;
