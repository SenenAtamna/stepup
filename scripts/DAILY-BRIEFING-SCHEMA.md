# Daily briefing schema readiness

Run `pnpm check:daily-briefing-schema` with the intended Supabase project's
`SUPABASE_PRODUCTION_URL` (or `VITE_SUPABASE_URL`) and its matching
`SUPABASE_SERVICE_ROLE_KEY` supplied securely by the environment.
The check only reads table metadata through zero-row REST requests. It never
runs the scheduler, claims a delivery, modifies preferences, or sends mail.
Do not put credentials in command-line arguments.

Run `pnpm test:daily-briefing-schema` for offline regression coverage.
Missing tables, missing columns, permission errors, and network failures must
fail readiness, rather than being treated as empty preferences.

## Production repair, 2026-11-12

Read-only inspection confirmed that all three `daily_briefing_*` tables and
their migration were absent, despite later unrelated migrations being recorded.
Applied the existing, unchanged
`supabase/migrations/20261110100000_daily_therapist_briefings.sql` through the
authorized Supabase migration interface. Supabase recorded it as
`20261112194313_daily_therapist_briefings`.
The migration adds the tables, enforces service-role-only access and RLS, and
reloads the PostgREST schema cache. It contains no recipient inserts or changes
to consent. Do not rename or edit the original migration to match the remote
timestamp; migration tools use different recording conventions.

All three zero-row REST probes passed after application. No scheduler was
manually invoked and no real-user email was sent as a test. The existing
production scheduler remains responsible for ordinary scheduled deliveries.
