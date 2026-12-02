---
name: Supabase test data isolation
description: Prevent automated database-writing tests from creating fixtures in StepUp's application project.
---

Database-writing integration and browser tests must use a dedicated Supabase test project, never the StepUp application project. If the isolated target is unavailable or cannot be verified as distinct, stop before schema changes, fixture creation, or cleanup.

**Why:** automated browser checks previously used the same Supabase project as the app, leaving test organizations and therapist profiles among real application records.

**How to apply:** verify the test project's identity against the application project's identity before any database write. Pass only test-project credentials to test processes; do not fall back to application credentials when test configuration is missing.

When a migration is applied through the Supabase SQL editor, the schema can be present while Supabase's migration list remains unchanged. Verify required tables, columns, and functions directly before running a browser smoke; migration-history presence alone is not proof of schema availability.

**Why:** a manually applied class-management migration appeared in the schema but not in the project's tracked migration list.

**How to apply:** use read-only schema probes against the designated test project, then run fixture-backed browser tests only after both the schema and project isolation are confirmed.
