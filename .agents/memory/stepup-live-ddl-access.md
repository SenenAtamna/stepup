---
name: StepUp live DDL access
description: How to apply and verify live Supabase grants, policies, and other database schema changes.
---

PostgREST access with the project's service-role key can read and mutate application data, but it cannot execute arbitrary SQL or change PostgreSQL grants and RLS policies. Do not treat the setup SQL template as already applied to an existing live project.

**Why:** PostgREST service-role access cannot change schema. The repo's schema-sync may return 401 even while the connected Supabase MCP migration tool remains authorized; that is not a reason to bypass the supported migration path.

**How to apply:** Confirm the target project and authorization, then prefer the connected Supabase MCP `applyMigration` tool when available; otherwise use a valid Management access token or the SQL editor. After DDL, issue `NOTIFY pgrst, 'reload schema'`, then verify the recorded migration, table/column presence, and effective grants/policies. Keep data-only updates separate from DDL so existing user records are not altered.

For public `SECURITY DEFINER` functions, Supabase may grant `EXECUTE` directly to `anon` and `authenticated`. Revoking only from `PUBLIC` is not sufficient. Trigger-only functions should also be revoked from client roles; grant RPC execution only to the role that needs it, and verify with `has_function_privilege` after applying the migration. The live child-owner helper accepts an optional user ID defaulting to `auth.uid()`, so one-argument calls resolve correctly.

**Why:** The security advisor exposed direct `anon` grants on newly added calendar functions even though the migration revoked `PUBLIC`; the live helper signature also differed from its one-argument call shape without being incompatible.

**How to apply:** Add a forward-only ACL migration rather than editing an already-applied migration. Revoke `anon` explicitly, preserve only intended authenticated RPC grants, and inspect live function defaults before treating overloads as missing.

Live migration history can contain newer feature migrations while an earlier related migration is still absent; the latest version alone does not prove that every required column exists.

**Why:** Profile contact updates began returning 500 because the live database had the phone field but had never received the service-update consent fields, despite later migrations being recorded.

**How to apply:** Before wiring a new profile field into an API update/select, verify the exact production columns and relevant migration records. When repairing drift, use a forward-only additive migration, then verify both the recorded migration and live schema.