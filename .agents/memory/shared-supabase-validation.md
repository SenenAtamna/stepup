---
name: Shared Supabase validation
description: Why migration synchronization and live database integration suites must run serially against the shared test project.
---

Schema synchronization and live Supabase integration suites must share one validation lock. Every integration workflow must finish schema synchronization and PostgREST readiness before starting tests.

**Why:** Parallel validators can run the same mutating integration suite against one persistent test project. Their disposable fixtures can collide or be cleaned up by another run, producing misleading access-control failures even when each suite passes alone. Concurrent migration runners also need database-level claims because workflows may be launched independently.

**How to apply:** Any new validation that applies migrations or runs live Supabase tests must use the existing shared validation lock and invoke schema synchronization first. Keep purely local unit tests outside this constraint when they do not touch the shared project.