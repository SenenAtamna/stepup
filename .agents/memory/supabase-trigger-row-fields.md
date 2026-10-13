---
name: Supabase trigger row fields
description: Avoid missing-field errors when one trigger function is attached to different PostgreSQL table row shapes.
---

When a trigger function is shared by tables with different columns, read optional actor fields through `to_jsonb(NEW)->>'field_name'` and cast the result, rather than referencing heterogeneous fields such as `NEW.author_id` and `NEW.created_by` in a `CASE`.

**Why:** PostgreSQL's trigger `NEW` value is a table-specific record; a reference to a field absent from the current table can raise `record "new" has no field ...`, even when the expression is meant for another table.

**How to apply:** Before reusing trigger functions across tables, compare their row shapes. For optional per-table fields, extract from the row's JSON representation and keep validation fail-closed when no actor field exists.
