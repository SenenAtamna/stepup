---
name: StepUp live DDL access
description: How to apply and verify live Supabase grants, policies, and other database schema changes.
---

PostgREST access with the project's service-role key can read and mutate application data, but it cannot execute arbitrary SQL or change PostgreSQL grants and RLS policies. Do not treat the setup SQL template as already applied to an existing live project.

**Why:** The live schema needs an authenticated Supabase Management API credential (or an operator using the Supabase SQL editor) for DDL. An unavailable or rejected management credential must not be bypassed with an unsafe workaround.

**How to apply:** Use a valid Supabase Management access token or the SQL editor to run the targeted schema statements. After DDL, reload PostgREST's schema cache before relying on REST probes; the PostgreSQL table can exist while PostgREST still returns a schema-cache 404. Then verify the effective grants/policies through the live API. Keep data-only updates, such as a system setting, separate from DDL so existing user records are not altered.