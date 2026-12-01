# Supabase SQL run order

For a **new empty Supabase project**, run every numbered schema file in ascending order, then `supabase/seed.sql`, and finally all three scripts in `supabase/verification/`. The [canonical README](../supabase/README.md) contains the exact file list. Each schema file is an independent transaction; stop if any file returns an error.

Every SQL file in `supabase/` is kept at or below 150 lines. Supabase provides the `auth` and `storage` schemas and the standard API roles required by the schema.

For an existing or live database, do not run the fresh-install snapshot. The former setup/migration files were removed from the workspace and the hosted database was not inspected or changed. Compare the deployed schema and migration ledger, back up the database, and prepare a reviewed forward-only migration from its real current state before upgrading.
