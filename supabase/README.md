# WashNow Supabase database

This directory has one canonical database definition, divided into small, purpose-named numbered sections. Every custom database object is defined once; do not recreate parallel definitions here. The former setup and migration SQL files were removed from the workspace.

## Install a new, empty Supabase project

Run each file separately in this exact order:

1. `01_types_and_sequences.sql`
2. `02a_identity_and_catalog_tables.sql`
3. `02b_identity_and_catalog_tables.sql`
4. `03a_booking_and_operations_tables.sql`
5. `03b_booking_and_operations_tables.sql`
6. `04a_washer_and_finance_tables.sql`
7. `04b_washer_and_finance_tables.sql`
8. `05_primary_and_unique_constraints.sql`
9. `06_foreign_key_constraints.sql`
10. `07_check_constraints.sql`
11. `08_identity_and_catalog_not_null_constraints.sql`
12. `09_booking_not_null_constraints.sql`
13. `10_washer_and_finance_not_null_constraints.sql`
14. `11_indexes.sql`
15. `12a_identity_and_shared_functions.sql`
16. `12b_identity_and_shared_functions.sql`
17. `13a_booking_lifecycle_functions.sql`
18. `13b_booking_lifecycle_functions.sql`
19. `13c_booking_lifecycle_functions.sql`
20. `14a_washer_assignment_functions.sql`
21. `14b_washer_assignment_functions.sql`
22. `14c_washer_assignment_functions.sql`
23. `14d_washer_assignment_functions.sql`
24. `15a_payment_and_refund_functions.sql`
25. `15b_payment_and_refund_functions.sql`
26. `16_finance_operations_functions.sql`
27. `17a_partner_payout_functions.sql`
28. `17b_partner_payout_functions.sql`
29. `17c_partner_payout_functions.sql`
30. `18_notifications_and_service_functions.sql`
31. `19_triggers.sql`
32. `20_customer_and_catalog_policies.sql`
33. `21_booking_and_support_policies.sql`
34. `22_washer_and_finance_policies.sql`
35. `23_storage_buckets.sql`
36. `24_table_grants.sql`
37. `25_function_grants.sql`
38. [`seed.sql`](seed.sql)
39. [`37_standardize_one_time_wash_prices.sql`](37_standardize_one_time_wash_prices.sql)
40. [`38_fix_payment_order_service_role_writes.sql`](38_fix_payment_order_service_role_writes.sql)
41. [`39_extend_supervisor_washer_offer_window.sql`](39_extend_supervisor_washer_offer_window.sql)
42. [`40_fix_washer_service_checklist_grants.sql`](40_fix_washer_service_checklist_grants.sql)
43. [`41_fix_washer_earnings_service_role_writes.sql`](41_fix_washer_earnings_service_role_writes.sql)
44. [`42_fix_review_service_role_grants.sql`](42_fix_review_service_role_grants.sql)
45. [`43_fix_customer_notification_service_role_grants.sql`](43_fix_customer_notification_service_role_grants.sql)
46. [`44_fix_monthly_supervisor_earnings.sql`](44_fix_monthly_supervisor_earnings.sql)
47. [`47_monthly_wash_schedules.sql`](47_monthly_wash_schedules.sql)
48. [`48_monthly_wash_service_workflow.sql`](48_monthly_wash_service_workflow.sql)
49. [`49_deduplicate_one_time_wash_packages.sql`](49_deduplicate_one_time_wash_packages.sql)
50. [`50_persist_monthly_wash_packages.sql`](50_persist_monthly_wash_packages.sql)
51. [`verification/verify_installation.sql`](verification/verify_installation.sql)
52. [`verification/verify_application_contract_tables.sql`](verification/verify_application_contract_tables.sql)
53. [`verification/verify_application_contract_workflows.sql`](verification/verify_application_contract_workflows.sql)

The schema expects Supabase-managed `auth` and `storage` schemas and standard `anon`, `authenticated`, and `service_role` roles. Configure the project URL, anon key, service role key, and payment provider secrets separately in the application environment.

## Existing project profile access fix

If the backend logs `Profile lookup failed` with PostgreSQL error `42501`, run [`26_fix_profile_service_role_grants.sql`](26_fix_profile_service_role_grants.sql) in the Supabase SQL Editor. The backend reads and updates the signed-in user's profile using the service role; the canonical table grants include the same least-privilege access. This small forward fix is safe for an existing database and does not change any profile data.

If the supervisor dashboard reports `permission denied for table bookings`, run [`27_fix_booking_service_role_grants.sql`](27_fix_booking_service_role_grants.sql) in the SQL Editor. It grants the backend service role the CRUD privileges used by booking workflows and extra charge requests; it does not grant browser roles access.

If the supervisor dashboard reports `Unable to load completed jobs`, run [`28_fix_completed_jobs_washer_read_grant.sql`](28_fix_completed_jobs_washer_read_grant.sql) after fix 27. The feed also reads supervisor-to-washer links; this grants only server-side `SELECT` access to `washers`.

If the washer dashboard shows `Authentication failed` or washer verification shows `Unable to complete this request`, run [`29_fix_washer_review_location_read_grant.sql`](29_fix_washer_review_location_read_grant.sql). Washer signup reconciliation needs server-side INSERT, SELECT, and UPDATE access to `washers` and `washer_locations`; browser roles remain revoked.

If washer jobs or daily earnings fail to load, run [30_fix_washer_workspace_read_grants.sql](30_fix_washer_workspace_read_grants.sql). It restores server-side SELECT access to the assignment, booking, customer, address, vehicle, package, payment, and washer-earnings records used by those views.

If either fixed admin email opens a customer dashboard, run [31_fix_configured_admin_account_roles.sql](31_fix_configured_admin_account_roles.sql). The backend also enforces these email-to-role mappings at authentication, so future requests repair the profile role if it drifts.

If the Admin Console overview fails to load, run [32_fix_admin_overview_read_grants.sql](32_fix_admin_overview_read_grants.sql). The overview needs server-side SELECT access to societies, service zones, and services.

If supportsstech@gmail.com was redirected to Admin finance instead of its Supervisor workspace, deploy the backend/frontend change and run [33_restore_supervisor_role_for_support_account.sql](33_restore_supervisor_role_for_support_account.sql). The obsolete accountant email mapping has been removed; only the configured Admin and Sub-admin addresses receive fixed staff roles.

If new Supervisor registrations still receive customer profiles, apply [34_fix_supervisor_signup_role.sql](34_fix_supervisor_signup_role.sql). It updates both current and legacy auth signup triggers and repairs existing profiles whose auth metadata records a Supervisor signup.

If saving, editing, or deleting a customer address returns a generic error, run [35_fix_customer_address_service_role_writes.sql](35_fix_customer_address_service_role_writes.sql). The address API requires server-side CRUD access; browser roles remain revoked.

If one-time wash prices still show old catalog amounts, deploy the updated backend and run [37_standardize_one_time_wash_prices.sql](37_standardize_one_time_wash_prices.sql) in the Supabase SQL Editor. It standardizes the three shared one-time tiers to ₹100, ₹130, and ₹150 for all vehicle types; checkout adds 18% GST separately.

If the three shared one-time wash tiers appear multiple times in the catalog, run [49_deduplicate_one_time_wash_packages.sql](49_deduplicate_one_time_wash_packages.sql) after migration 37. It keeps one active row per tier and retires duplicate rows without deleting package records referenced by past bookings.

To store monthly plans as package records and show them in the Admin catalog, run [50_persist_monthly_wash_packages.sql](50_persist_monthly_wash_packages.sql) after migration 49, then deploy the updated backend. It stores Basic, Standard, and Premium plans for hatchback, sedan, SUV, and luxury categories, marks them with `plan_washes` (4, 8, or 12), and keeps the existing per-wash schedule workflow.

If payment checkout returns “Payment checkout is temporarily unavailable” with PostgreSQL `42501`, run [38_fix_payment_order_service_role_writes.sql](38_fix_payment_order_service_role_writes.sql) in the Supabase SQL Editor, then restart/redeploy the backend and retry the same booking. The reservation RPC requires server-side INSERT and limited UPDATE access to `payments`; attaching a Razorpay order requires UPDATE access to `provider_order_id`. Installation verification now checks these grants. The migration does not grant browser access or change existing payment data.

If a supervisor-sent washer offer disappears before the washer can respond, deploy the updated backend and run [39_extend_supervisor_washer_offer_window.sql](39_extend_supervisor_washer_offer_window.sql) in the Supabase SQL Editor. It gives washers 5 minutes to respond and returns paid, unassigned bookings with no live offer to the supervisor queue so they can be offered again.

If the washer service page reports `permission denied for table service_checklist_items`, run [40_fix_washer_service_checklist_grants.sql](40_fix_washer_service_checklist_grants.sql) in the Supabase SQL Editor. It grants the backend the read access needed for configured checklist items and the read/write access needed for per-booking checklists; browser access remains revoked.

If customer service confirmation reports `permission denied for table washer_earnings`, run [41_fix_washer_earnings_service_role_writes.sql](41_fix_washer_earnings_service_role_writes.sql) in the Supabase SQL Editor. The backend needs INSERT, SELECT, and UPDATE access to create and release earning records; browser access remains revoked.

If submitting a customer review reports `permission denied for table reviews`, run [42_fix_review_service_role_grants.sql](42_fix_review_service_role_grants.sql) in the Supabase SQL Editor. The server review API needs INSERT and SELECT access; browser roles remain without direct review-table access.

If customer notifications fail with PostgreSQL error `42501`, run [43_fix_customer_notification_service_role_grants.sql](43_fix_customer_notification_service_role_grants.sql) in the Supabase SQL Editor, then restart/redeploy the backend and reload the customer app. The API needs server-side SELECT on `customers` and `customer_notifications`, plus `read_at`-only UPDATE access. Browser roles receive no direct notification table access. Fresh-install verification checks these grants.

If completed, paid monthly bookings show no supervisor commission, deploy the updated backend and run [44_fix_monthly_supervisor_earnings.sql](44_fix_monthly_supervisor_earnings.sql) in the Supabase SQL Editor. It grants the backend its required supervisor-ledger writes and repairs only eligible paid, validated, customer-confirmed bookings at the 15% supervisor rate. It does not change settled or in-flight payouts.

To enable monthly plans to generate dated wash visits, run [`47_monthly_wash_schedules.sql`](47_monthly_wash_schedules.sql) in the Supabase SQL Editor before deploying the updated backend and frontend. It adds the isolated monthly schedule table and server-only grants; browser roles receive no direct table access.

For existing monthly schedules, run [`48_monthly_wash_service_workflow.sql`](48_monthly_wash_service_workflow.sql) after migration 47 and deploy the updated backend and frontend. It enables washer acceptance, travel, arrival, before/after photos, wash progress, per-visit completion, and one review per monthly visit. Customers can view signed visit photos and rate/skip each completed monthly wash from booking details. Photos use the existing private `service-photos` bucket.

If saving a vehicle or removing one from the customer list fails, run [36_fix_customer_vehicle_service_role_writes.sql](36_fix_customer_vehicle_service_role_writes.sql). The API needs server-side INSERT, SELECT, and UPDATE access to ehicles; browser roles remain revoked.

## Existing or live projects

These files together are a fresh-install snapshot, not upgrade scripts. Do not run them against a database containing application data. The old migration chain was intentionally removed from the workspace, and this work did not inspect or modify a hosted Supabase database. Before upgrading an existing project, compare its deployed schema and `supabase_migrations.schema_migrations` history with these files, take a backup, and prepare a reviewed forward-only migration from that actual starting state. Do not infer that the live database matches these files.

## Validation

The ordered schema sections and seed were applied to a fresh PGlite database with local stand-ins for Supabase-managed auth/storage objects. Both SQL verification scripts and the application contract checks passed. PGlite validation does not replace testing against a Supabase staging project, especially for managed auth, storage, extensions, and hosted privileges.
