-- The server initializes, reads, and updates washer service checklists.
-- Keep checklist access server-side; browser roles remain revoked.
BEGIN;

GRANT SELECT ON TABLE public.service_checklist_items TO service_role;
GRANT INSERT, SELECT, UPDATE ON TABLE public.booking_service_checklist TO service_role;

COMMIT;
