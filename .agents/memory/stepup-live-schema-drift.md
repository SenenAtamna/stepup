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

**Why:** the live DB predates the templates and DDL cannot be run; code that
assumes the template schema silently 500s in production.
**How to apply:** before any insert/update against a live table, verify actual
columns (service-role `select=*&limit=1` or a probe insert); when a column is
missing, encode into an existing text/JSON field or scope through a related
table instead of adding columns.
