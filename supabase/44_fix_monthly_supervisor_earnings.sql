-- Repair eligible historical supervisor earnings and grant the backend the
-- finance-table writes required by the earning service. Browser access remains revoked.
BEGIN;

GRANT INSERT, SELECT, UPDATE ON TABLE public.supervisor_earnings TO service_role;

WITH eligible AS (
  SELECT b.id AS booking_id, b.assigned_washer_id AS washer_id,
         w.supervisor_id,
         round(greatest(0, b.total_amount - b.platform_fee - b.tax_amount), 2) AS gross,
         coalesce(b.platform_fee, 0) AS platform_fee,
         coalesce(b.tax_amount, 0) AS gst_amount
  FROM public.bookings b
  JOIN public.washers w ON w.id = b.assigned_washer_id
  JOIN public.profiles s ON s.id = w.supervisor_id AND s.role = 'supervisor' AND s.is_active = true
  WHERE b.customer_confirmed_at IS NOT NULL
    AND b.service_validated_at IS NOT NULL
    AND b.payment_hold_at IS NULL
    AND b.status::text IN ('customer_confirmed', 'payment_completed', 'closed')
    AND coalesce(b.supervisor_commission_percent_snapshot, 15) > 0
    AND EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.booking_id = b.id AND p.status = 'paid' AND p.amount >= b.total_amount
    )
), amounts AS (
  SELECT eligible.*,
         round(gross * 0.15, 2) AS supervisor_amount
  FROM eligible
)
INSERT INTO public.supervisor_earnings (
  booking_id, supervisor_id, washer_id, gross_amount, platform_fee_amount,
  gst_amount, commission_base_amount, supervisor_amount, commission_percent, status
)
SELECT booking_id, supervisor_id, washer_id, gross, platform_fee, gst_amount,
       gross, supervisor_amount, 15, 'pending'
FROM amounts
WHERE supervisor_amount > 0
ON CONFLICT (booking_id) DO UPDATE
SET supervisor_id = EXCLUDED.supervisor_id,
    washer_id = EXCLUDED.washer_id,
    gross_amount = EXCLUDED.gross_amount,
    platform_fee_amount = EXCLUDED.platform_fee_amount,
    gst_amount = EXCLUDED.gst_amount,
    commission_base_amount = EXCLUDED.commission_base_amount,
    supervisor_amount = EXCLUDED.supervisor_amount,
    commission_percent = EXCLUDED.commission_percent
WHERE public.supervisor_earnings.status = 'held'
  AND public.supervisor_earnings.payout_operation_id IS NULL;

COMMIT;
