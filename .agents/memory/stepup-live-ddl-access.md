---
name: StepUp live DDL access
description: How to apply and verify live Supabase grants, policies, and other database schema changes.
---

PostgREST access with the project's service-role key can read and mutate application data, but it cannot execute arbitrary SQL or change PostgreSQL grants and RLS policies. Do not treat the setup SQL template as already applied to an existing live project.

**Why:** PostgREST service-role access cannot change schema. The repo's schema-sync may return 401 even while the connected Supabase MCP migration tool remains authorized; that is not a reason to bypass the supported migration path.

**How to apply:** Confirm the target project and authorization, then prefer the connected Supabase MCP `applyMigration` tool when available; otherwise use a valid Management access token or the SQL editor. After DDL, issue `NOTIFY pgrst, 'reload schema'`, then verify the recorded migration, table/column presence, and effective grants/policies. Keep data-only updates separate from DDL so existing user records are not altered.