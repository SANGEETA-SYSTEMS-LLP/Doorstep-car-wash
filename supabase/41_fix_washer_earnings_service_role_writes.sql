-- The backend creates and releases washer earning records after service
-- confirmation. Browser roles remain without direct finance-table access.
BEGIN;

GRANT INSERT, SELECT, UPDATE ON TABLE public.washer_earnings TO service_role;

COMMIT;
