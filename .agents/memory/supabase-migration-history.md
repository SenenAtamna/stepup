---
name: Supabase migration history
description: Test-schema sync rejects changing the contents of an already-recorded migration filename.
---

When the test Supabase project reports that an applied migration changed, preserve the recorded migration and add a new migration with a later timestamp instead of editing the old file. Production migration-history names may not match current repository filenames, so verify expected tables, functions, and grants directly before calling a migration pending.

**Why:** The schema sync tracks migration contents and intentionally blocks history rewrites, even when the local filename is still present.

**How to apply:** Before rerunning schema sync after changing a migration, check whether that timestamp is already recorded remotely; if it is, create a forward-only migration. For production readiness, use migration history as a clue and confirm the actual schema and privileges.

The connected Supabase MCP `applyMigration` tool records a generated execution-time version rather than preserving the repository migration filename's timestamp. For example, applying the December 1 campaign migration to the isolated test project recorded it under a November 29 version. Prefer the repository's managed test-schema sync when it is available and authorized; if MCP application is necessary, inspect the recorded version and account for a later repository sync replaying the migration. The migration SQL should be idempotent before relying on that replay.

**Why:** A generated version can be earlier than the migration file's intended timestamp and can make the remote history differ from the repository history.

**How to apply:** Do not assume the MCP migration name controls its version. Check `listMigrations` after every MCP-applied migration, especially before later running repository-based schema synchronization.