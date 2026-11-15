---
name: Supabase migration history
description: Test-schema sync rejects changing the contents of an already-recorded migration filename.
---

When the test Supabase project reports that an applied migration changed, preserve the recorded migration and add a new migration with a later timestamp instead of editing the old file. Production migration-history names may not match current repository filenames, so verify expected tables, functions, and grants directly before calling a migration pending.

**Why:** The schema sync tracks migration contents and intentionally blocks history rewrites, even when the local filename is still present.

**How to apply:** Before rerunning schema sync after changing a migration, check whether that timestamp is already recorded remotely; if it is, create a forward-only migration. For production readiness, use migration history as a clue and confirm the actual schema and privileges.