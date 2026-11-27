# Manual washer and supervisor payouts

Customer payments continue through Razorpay. Washer and supervisor transfers are made outside the application by an authorized Admin or Accountant using the company's bank or UPI service. The application records the actual transfer reference and does not initiate transfers.

## Database deployment

For an existing Supabase project, review the applied migration history and apply only missing migrations in filename order. This feature is added by `supabase/migrations/20261127120000_manual_partner_payout_ledger.sql`. Back up the database before applying it. Do not run `FRESH_INSTALL.sql` against an existing project.

For a new empty project, rebuild `supabase/FRESH_INSTALL.sql` from the ordered setup and migration files and run the consolidated file only after reviewing it. Then run both verification scripts in `supabase/verification/`.

The migration creates private payout, transaction, audit, and payment-proof records. Eligible payout records are generated from backend-created earnings only after service validation, customer confirmation, captured Razorpay payment, and no dispute or payment hold. Separate records are created for the washer and for an eligible assigned supervisor. Existing legacy payout reservations are excluded so an in-flight transfer cannot be duplicated.

## Manual process

1. Wait for the service to be validated and confirmed by the customer, and for the Razorpay payment to be captured. Admin receives a service-finance notification.
2. Open Admin → Payout Management and approve the completed service after reviewing its confirmations, payment, and calculated washer/supervisor earnings. Only then are separate recipient payout records generated.
3. Transfer each approved amount outside the app using UPI or bank transfer.
4. Record the real transaction reference/UTR, date, method, and whether the transfer succeeded. Add optional notes or a JPG, PNG, or PDF proof (up to 5 MB).
5. A successful attempt marks the payout Paid and sends a notification to the recipient. A failed attempt remains in history and the payout can be retried with a new transfer.
6. Use Payout History to filter and export records as CSV.

The backend rechecks eligibility and amount, prevents a payout from being marked paid without a successful transaction record, prevents duplicate successful references, and blocks edits to paid payouts. Failed attempts are retained. Payout proof files are stored in a private bucket and served through short-lived signed URLs to authorized finance users.

## Finance and operational notes

- Razorpay customer-payment credentials and webhooks are unchanged.
- Verify current payout calculations and package commission rates against the business agreement before production payouts.
- Apply and verify the migration in staging before production. The workspace cannot apply it to a hosted Supabase database or verify the company's external bank transfers.
- The manual ledger provides transaction history and Admin monitoring; it does not initiate or verify an external bank/UPI transfer. Admin must enter the actual reference after the transfer succeeds.
