-- WashNow schema section. Run in the order listed in README.md.
BEGIN;
-- Storage bucket configuration
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('manual-payout-proofs','manual-payout-proofs',false,5242880,ARRAY['image/jpeg','image/png','application/pdf']::text[]),
('service-photos','service-photos',false,5242880,ARRAY['image/jpeg','image/png','image/webp']::text[])
ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,public=EXCLUDED.public,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;
COMMIT;
