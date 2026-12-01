-- Standardize legacy one-time package rows across all vehicle categories.
-- Monthly plan prices remain unchanged. GST is calculated separately by checkout.
BEGIN;

UPDATE public.service_packages
SET
  name = CASE lower(btrim(name))
    WHEN 'basic car wash' THEN 'Essential Exterior Wash'
    WHEN 'essential exterior wash' THEN 'Essential Exterior Wash'
    WHEN 'interior cleaning' THEN 'Plus Exterior Wash'
    WHEN 'plus exterior wash' THEN 'Plus Exterior Wash'
    WHEN 'complete detailing' THEN 'Premium Exterior Wash'
    WHEN 'premium exterior wash' THEN 'Premium Exterior Wash'
  END,
  description = CASE lower(btrim(name))
    WHEN 'basic car wash' THEN 'One exterior wash for one registered vehicle. GST at 18% is charged separately.'
    WHEN 'essential exterior wash' THEN 'One exterior wash for one registered vehicle. GST at 18% is charged separately.'
    WHEN 'interior cleaning' THEN 'One enhanced exterior wash for one registered vehicle. GST at 18% is charged separately.'
    WHEN 'plus exterior wash' THEN 'One enhanced exterior wash for one registered vehicle. GST at 18% is charged separately.'
    WHEN 'complete detailing' THEN 'One premium exterior wash for one registered vehicle. GST at 18% is charged separately.'
    WHEN 'premium exterior wash' THEN 'One premium exterior wash for one registered vehicle. GST at 18% is charged separately.'
  END,
  vehicle_type = 'all vehicles',
  price = CASE lower(btrim(name))
    WHEN 'basic car wash' THEN 100
    WHEN 'essential exterior wash' THEN 100
    WHEN 'interior cleaning' THEN 130
    WHEN 'plus exterior wash' THEN 130
    WHEN 'complete detailing' THEN 150
    WHEN 'premium exterior wash' THEN 150
  END,
  updated_at = now()
WHERE lower(btrim(name)) IN (
  'basic car wash', 'essential exterior wash',
  'interior cleaning', 'plus exterior wash',
  'complete detailing', 'premium exterior wash'
)
AND lower(name) NOT LIKE '%monthly%';

COMMIT;
