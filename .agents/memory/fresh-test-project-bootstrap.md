---
name: Fresh Supabase test bootstrap
description: Why the application setup SQL cannot be replayed unchanged as a historical migration baseline.
---

The current application setup SQL is not a migration-zero baseline for a fresh
test project. It mixes newer schema definitions with missing legacy prerequisites.

**Why:** Fresh-project setup encountered an ambiguous overloaded ownership
function, a pre-existing report-share table and consent constraint, and missing
legacy tables when replaying historical migrations.

**How to apply:** Inspect the documented test-only bootstrap compatibility steps
in `scripts/test-fixtures/README.md` before initializing another isolated project.
Never rewrite historical migrations or falsely mark failed migrations as applied.
The test legacy prerequisites default-deny unrelated tables, so their results
must not be presented as production-wide RLS parity.
