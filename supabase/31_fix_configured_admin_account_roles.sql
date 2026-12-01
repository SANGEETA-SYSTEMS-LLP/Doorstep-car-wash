-- Repair the two fixed staff accounts if they were previously created as
-- customer accounts. Inactive accounts remain inactive.
BEGIN;

UPDATE public.profiles AS profile
SET role = CASE lower(btrim(auth_user.email))
  WHEN 'ssadmin@sangeetasystems.com' THEN 'super_admin'::public.user_role
  WHEN 'atalari04@gmail.com' THEN 'sub_admin'::public.user_role
END,
updated_at = now()
FROM auth.users AS auth_user
WHERE auth_user.id = profile.id
  AND lower(btrim(auth_user.email)) IN (
    'ssadmin@sangeetasystems.com',
    'atalari04@gmail.com'
  )
  AND profile.role IS DISTINCT FROM CASE lower(btrim(auth_user.email))
    WHEN 'ssadmin@sangeetasystems.com' THEN 'super_admin'::public.user_role
    WHEN 'atalari04@gmail.com' THEN 'sub_admin'::public.user_role
  END;

COMMIT;
