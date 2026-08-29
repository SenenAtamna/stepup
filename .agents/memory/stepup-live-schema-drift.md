---
name: StepUp live-schema drift (sessions, child_files)
description: The live Supabase schema is MISSING columns the repo's sql-templates.ts documents; verify columns before insert/update, encode extras in text fields.
---

The repo's `sql-templates.ts` documents an INTENDED schema that was never fully
applied to the live Supabase project (no DDL possible). Known live gaps:

- `sessions` has ONLY: id, child_id, observations, date, created_at,
  worksheet_name, is_locked. NO engagement_level / goal_areas / therapist_id.
  Inserting those columns fails with PGRST204. SessionDialog therefore encodes
  engagement ("**רמת מעורבות:** N/5") and goals ("**מטרות שנעבדו:** a; b") into
  the observations text and regex-parses them back on edit-load.
- `child_files` has NO therapist_id column — access is scoped via child_id →
  children RLS only.
- Session-linked goal progress is stored in observations as validated marker
  lines, because adding a session progress column would require unavailable
  live DDL; the workflow guard migration validates those markers against the
  child’s existing yearly_goals JSONB.

**Why:** the live DB predates the templates and DDL cannot be run; code that
assumes the template schema silently 500s in production.
**How to apply:** before any insert/update against a live table, verify actual
columns (service-role `select=*&limit=1` or a probe insert); when a column is
missing, encode into an existing text/JSON field or scope through a related
table instead of adding columns.

The live Supabase schema can also lag behind source migrations: the historical
share transition columns and RPC may be absent even while the migration exists
in the repository. When a Supabase Management credential is available, apply
the pending migration through the supported project database-management path;
PostgREST service-role access alone cannot perform DDL. Keep the transition
integration check fail-closed until the live migration is applied; do not add a
compatibility skip for missing transition infrastructure.

**Why:** silently skipping this check would allow the owner-reviewed bridge to
ship without proving that historical collaborators can be converted safely.
**How to apply:** treat a missing transition column/RPC as a release-blocking
schema-drift finding and apply the migration through the supported Supabase
project migration path before expecting the integration check to pass.
