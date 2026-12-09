-- Persist monthly wash plans in the shared package catalog.
-- Monthly plans remain distinct from one-time packages through plan_washes.
BEGIN;

ALTER TABLE public.service_packages
  ADD COLUMN IF NOT EXISTS plan_washes integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'service_packages_plan_washes_check'
      AND conrelid = 'public.service_packages'::regclass
  ) THEN
    ALTER TABLE public.service_packages
      ADD CONSTRAINT service_packages_plan_washes_check
      CHECK (plan_washes IS NULL OR plan_washes IN (4, 8, 12));
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS service_packages_active_monthly_plan_unique
  ON public.service_packages (service_id, vehicle_type, plan_washes)
  WHERE is_active = true AND plan_washes IS NOT NULL;

DO $$
DECLARE
  wash_service_id uuid;
BEGIN
  SELECT package.service_id INTO wash_service_id
  FROM public.service_packages AS package
  WHERE package.is_active = true
    AND lower(btrim(package.name)) = 'essential exterior wash'
    AND lower(btrim(package.vehicle_type)) IN ('all vehicles', 'all', 'all car types', 'one time')
  ORDER BY package.duration_minutes DESC, package.created_at ASC, package.id ASC
  LIMIT 1;

  IF wash_service_id IS NULL THEN
    RAISE EXCEPTION 'Cannot create monthly plans: no active Essential Exterior Wash package is configured.';
  END IF;

  INSERT INTO public.service_packages (
    service_id, name, description, vehicle_type, price, duration_minutes,
    washer_commission_percent, is_active, supervisor_commission_percent, plan_washes
  )
  SELECT
    wash_service_id,
    tier.plan_name || ' - ' || category.display_name,
    tier.washes::text || ' exterior washes per month for one registered vehicle. GST at 18% is charged separately.',
    category.vehicle_type,
    tier.price,
    60,
    60,
    true,
    15,
    tier.washes
  FROM (VALUES
    ('hatchback', 'Hatchback', 399, 699, 999),
    ('sedan', 'Sedan', 449, 799, 1099),
    ('suv', 'SUV', 499, 899, 1299),
    ('luxury', 'Luxury', 599, 1099, 1499)
  ) AS category(vehicle_type, display_name, basic_price, standard_price, premium_price)
  CROSS JOIN LATERAL (VALUES
    ('Basic Monthly Plan', 4, category.basic_price),
    ('Standard Monthly Plan', 8, category.standard_price),
    ('Premium Monthly Plan', 12, category.premium_price)
  ) AS tier(plan_name, washes, price)
  ON CONFLICT (service_id, vehicle_type, plan_washes)
    WHERE is_active = true AND plan_washes IS NOT NULL
  DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    price = EXCLUDED.price,
    duration_minutes = EXCLUDED.duration_minutes,
    washer_commission_percent = EXCLUDED.washer_commission_percent,
    supervisor_commission_percent = EXCLUDED.supervisor_commission_percent,
    is_active = true,
    updated_at = now();
END;
$$;

COMMIT;
