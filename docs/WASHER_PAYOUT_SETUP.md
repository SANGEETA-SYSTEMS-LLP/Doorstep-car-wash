# Washer and supervisor payout setup

Washer and supervisor earnings flow into the manual partner payout ledger. Eligible earnings are synchronized from booking, payment, and earnings changes. Payout approval and transaction recording are restricted to active Admin or Accountant accounts; payout history is immutable and audited.

For a **new empty Supabase project**, install the current schema and service catalog using the steps in [`supabase/README.md`](../supabase/README.md), then run both verification scripts. The canonical schema includes the row-type-safe partner payout trigger and the current supervisor assignment lock timeouts.

For an **existing project**, do not run the fresh-install snapshot. Compare its deployed database with the current schema and migration ledger, back it up, then prepare and review a forward-only migration from the actual deployed state. This workspace does not retain the old migration chain, and no hosted Supabase database was changed by this work.

The application does not initiate automatic payouts. Finance staff must record each external payout through the audited manual payout workflow.
