# CI

The workflow lives in `.github/workflows/ci.yml` and runs on every pull request and on pushes to `main`.

## What runs

| Job | What it checks | Blocking |
| --- | --- | --- |
| Typecheck | `pnpm run typecheck` (libraries and every artifact) | yes |
| Generated files | `--check` mode of the library, questionnaire, output-guidance and organization-plan-schema generators | yes |
| Web tests | production-server route tests, `vitest` for `artifacts/stepup` and `artifacts/stepup-school-clinic` | yes |
| API tests (no external services) | `vitest` for `artifacts/api-server`, excluding the suites listed below | yes |
| API tests (extended) | the excluded suites, with LibreOffice and the runner's PostgreSQL `initdb` | no (informational) |

Placeholder values are used for `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `APP_PUBLIC_URL` and `DATABASE_URL`. No secrets are configured, and email delivery and live AI calls are disabled (`EMAIL_DELIVERY_DISABLED=1`, `AI_LIVE_TESTS_DISABLED=1`).

## What does not run in CI

- `pnpm run release:gate` and the `*:browser-smoke` scripts. They need a real Supabase test project (`SUPABASE_TEST_*`), an access token, or a deployed app. Run them manually before releasing.
- `annual-work-plan-real-ai.e2e.test.ts` and any live AI check. Live AI is disabled by design.
- Integration tests that need an isolated Supabase test project. They are skipped by the existing test setup when `SUPABASE_TEST_*` is not configured.

## Suites that need external tools

These API suites are excluded from the blocking job because the plain runner image lacks what they need:

- `test/visual-worksheet-docx.test.ts` needs LibreOffice (`libreoffice` binary) and `pdfinfo` (poppler-utils).
- `test/approved-clinical-goal-bank-migration.test.ts`, `test/organization-capabilities-sql.test.ts`, `test/organization-classes-migration.test.ts` and `test/organization-plan-documents-migration.test.ts` start a temporary PostgreSQL (`initdb`).
- `test/approved-clinical-goal-bank-migration.test.ts` also reads `attached_assets/Pasted--system-architecture-AI-Clinical-Decision-Engine-School_1788079749824.txt`, which is not committed to the repository, so it fails on a fresh checkout until that file is added or the test stops depending on it.

The extended job installs those tools. It is informational until it has proven stable; once it is green on `main`, remove `continue-on-error: true` and drop the `--exclude` flags from the blocking job.

## Running the same checks locally

```bash
pnpm install --frozen-lockfile
pnpm run typecheck
(cd artifacts/stepup && VITE_SUPABASE_URL=https://ci-placeholder.supabase.co VITE_SUPABASE_ANON_KEY=ci-placeholder-anon-key pnpm exec vitest run)
(cd artifacts/stepup-school-clinic && pnpm exec vitest run)
(cd artifacts/api-server && APP_PUBLIC_URL=https://stepupapp.co DATABASE_URL=postgres://ci:ci@127.0.0.1:5432/ci node scripts/run-vitest.mjs)
```
