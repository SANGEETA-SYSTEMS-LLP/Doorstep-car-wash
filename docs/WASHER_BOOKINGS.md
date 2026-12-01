# Washer bookings and assignment

Washer offer acceptance and supervisor assignment use the atomic RPCs in the canonical Supabase schema at [`supabase/14_washer_assignment_functions.sql`](../supabase/14_washer_assignment_functions.sql). The workflow checks washer identity, active/verified/available state, fresh location, service radius, and overlapping assigned bookings. Assignment locks are bounded and conflicting requests are returned for refresh/retry rather than leaving requests waiting indefinitely.

Install new empty projects using [`supabase/README.md`](../supabase/README.md). For existing projects, review the actual schema and migration ledger and deploy a forward-only migration; do not run the fresh-install snapshot against existing data.

The current schema has no working-hour contract, so working-hours enforcement remains unimplemented.
