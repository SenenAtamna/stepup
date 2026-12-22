---
name: Release gate Supabase token
description: The release gate needs a project-scoped Supabase Management token with database SQL access.
---

The release gate's test-schema synchronization uses the Supabase Management API database query endpoint. A Supabase service-role key alone is not enough; `SUPABASE_ACCESS_TOKEN` must be a valid, unexpired Management token scoped to the designated test project with database read/write SQL access.

**Why:** An expired or insufficient Management token causes schema synchronization to return 401/403 and blocks the release gate even when the live Supabase migration and all application checks are healthy.

**How to apply:** Use a short-lived project-scoped token for release verification, store it only as the Replit `SUPABASE_ACCESS_TOKEN` secret, and rerun `release:gate` after rotating it. Never paste the token into chat or logs.

If a confirmed valid token changes the failure to a Management API 500 with PostgreSQL `28P01` authentication failure for `postgres`, stop rotating the token. The project's database connection credentials need separate investigation; the Supabase project can report `ACTIVE_HEALTHY` while both the Management API and Supabase migration listing fail this way.

**Why:** The test project returned this exact failure after accepting a refreshed Management token, and the Supabase migration-listing integration reproduced it.

**How to apply:** Check or repair the designated test project's database connection/password in Supabase before rerunning schema synchronization. Do not request or expose the database password in chat.