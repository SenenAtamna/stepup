# Isolated Supabase browser tests

Database-writing tests must use a dedicated Supabase project. Never substitute
the application's URL or service-role key when test configuration is missing.
`assertIsolatedTestProject` in `../sync-test-supabase-schema.mjs` verifies the
designated reference against the test URL and rejects the application project.

Required configuration:

- `SUPABASE_TEST_URL`, `SUPABASE_TEST_PROJECT_REF`
- `SUPABASE_TEST_ANON_KEY`, `SUPABASE_TEST_SERVICE_ROLE_KEY` (secure secrets)
- `SUPABASE_ACCESS_TOKEN` (Management API access to the test project)
- `SUPABASE_PRODUCTION_URL` or `VITE_SUPABASE_URL` for the isolation comparison

The browser, API, and both web frontends must all use the test configuration.
Changing test variables alone does **not** redirect ordinary preview workflows.
Keep ordinary application connection variables unchanged outside isolated test
processes. Never log keys or commit generated account credentials.

## Fresh-project bootstrap limitations

The current application setup template is **not** a historical baseline for
replaying all repository migrations. It already installs newer functions,
tables and constraints while omitting some older legacy tables.

The initial isolated project was prepared with the exported `SQL_SETUP_SCRIPT`
from `artifacts/stepup/src/utils/sql-templates.ts`. Before migration replay:

- The template's one-argument `is_child_owner(uuid)` was renamed
  `baseline_is_child_owner`, preserving policy dependencies while avoiding
  ambiguity with the migration's two-argument function with a default argument.
- The empty `report_share_invitations` table was rebuilt by its historical
  migration; the operation explicitly refused a table containing rows.
- `legacy-base-tables.sql` supplied missing historical prerequisite tables.
- The preinstalled `profiles_service_updates_consent_timestamp_check` was
  removed before its migration recreated it.

These are test-project setup operations, **not production migrations**. Do not
repeat them on a populated database. Existing migration files must not be
rewritten or marked applied merely to bypass failures.

The legacy prerequisite fixture intentionally gives unrelated legacy tables no
client access. It is sufficient for API-mediated organization tests, but it is
**not evidence of production-wide RLS parity**. Ecological and school/clinic
tables, functions and permissions come from the actual repository migrations.

After bootstrap, run:

```sh
flock -x /tmp/stepup-validation.lock -c 'pnpm run sync:test-schema'
```

All repository migrations must finish and the PostgREST readiness probe must
pass before creating browser fixtures.

## Plan creation regression

Run `pnpm run test:plan-creation` only with the isolated Supabase variables
above. The API integration creates four disposable synthetic therapist accounts,
one manager, three fictional children, and exactly one private IEP, one
organization IEP, and one ecological IEP. It checks each therapist's read
permissions, downloads the two organization documents, stubs AI and captures
email attempts, then removes its rows, accounts, and any private-plan files.
Without a complete isolated target, the database-writing suite is skipped;
the unit tests still verify that missing or production-matching targets are
rejected before setup writes.

Schema synchronization also provisions a persistent **synthetic test admin**
and private `child-documents` / `school-clinic-documents` buckets through
`provision-test-services.mjs`. Several existing suites require an admin already
present. This account uses a generated password (not retained or logged) and an
`example.test` address. It is test infrastructure, unlike per-run child/user
fixtures that must be cleaned up. This provisioner refuses the live project.

## Teacher mobile regression acceptance

Use a 390px viewport and synthetic records only:

1. Sign in as an organization manager and select kindergarten teacher as their
   organization profession, without changing their private-practice profession.
2. Explicitly assign the manager to a synthetic organization child.
3. Open the prominent ecological profile entry and verify the teacher's own
   questionnaire appears.
4. Save a uniquely marked answer/note; reload and verify the saved value through
   the UI and real authenticated API.
5. Repeat entry/reload checks in both the school/clinic artifact and StepUp's
   organization child profile, checking visible controls for overflow/overlap.
6. Use another assigned user to verify independent own answers; verify that
   forged authorship cannot overwrite the manager's contribution.
7. Use another organization to verify denied access to the first organization's
   child and contributions, including direct API requests.
8. Remove synthetic records/accounts in teardown and restore any workflow
   overrides. Do not call a logged-out screenshot authenticated verification.
