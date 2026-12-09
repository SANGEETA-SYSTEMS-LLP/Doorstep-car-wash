-- Keep one active catalog row for each shared one-time wash tier.
-- Older seed data created one row per vehicle category. Migration 37 changed
-- those rows to "all vehicles", so the formerly distinct rows became active
-- duplicates. Preserve old booking references by retiring duplicates instead
-- of deleting them. Keep the longest duration to avoid underestimating slot
-- occupancy now that each tier applies to every vehicle type.
BEGIN;

WITH ranked_one_time_packages AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY lower(btrim(name))
      ORDER BY duration_minutes DESC, created_at ASC, id ASC
    ) AS duplicate_rank
  FROM public.service_packages
  WHERE is_active = true
    AND lower(btrim(name)) IN (
      'essential exterior wash',
      'plus exterior wash',
      'premium exterior wash'
    )
    AND lower(btrim(vehicle_type)) IN ('all vehicles', 'all', 'all car types', 'one time')
)
UPDATE public.service_packages AS package
SET is_active = false,
    updated_at = now()
FROM ranked_one_time_packages AS ranked
WHERE package.id = ranked.id
  AND ranked.duplicate_rank > 1;

COMMIT;
