# StepUp

StepUp helps therapists and school or clinic teams plan, document, and follow children's care while keeping each profession's information separated.

## Repository map

- `artifacts/` contains the seven Replit artifacts and their individual preview and production configurations.
- `lib/` contains shared API types and clients, profession-specific clinical content, the OpenAI integration, and the small PostgreSQL/Drizzle support package.
- `scripts/` contains code generators, isolated-test-project setup, browser checks, and release validation.
- `supabase/migrations/` contains forward-only Supabase SQL migrations.
- `md/` contains clinical grounding documents compiled into generated TypeScript for the API.
- `docs/` contains operational and product notes; `.github/workflows/ci.yml` defines GitHub CI.

## Architecture and safety

- This is a pnpm workspace using Node.js 24 and TypeScript. The main web application and the school/clinic workspace are separate React/Vite artifacts. The mobile application uses Expo.
- The API is Express 5. Application authentication and most user, child, plan, and organization data access use Supabase and its access policies. `@workspace/db` provides the PostgreSQL pool and Drizzle schema helpers used by API health and metrics routes; `DATABASE_URL` is therefore required by the API package but is not the main application-data store.
- AI requests go through the Replit-managed OpenAI integration. Keep clinical information out of logs and use the existing server-side privacy and redaction boundaries.
- Profession-specific clinical sources stay separate. Do not mix clinical content across professions or bypass server-side authorization and organization assignments.
- Email scheduling stays inside the application so consent, claims, retries, and idempotency are checked at dispatch. `/api/internal/run-scheduled-jobs` requires `SCHEDULER_CRON_SECRET`; its setup and cron guidance are in `docs/scheduler-cron-setup.md`.
- Keep all user-facing StepUp wording in Hebrew. Share child-profile presentation components between private and organization profiles; keep data hooks, loading, and organization permissions in their page containers and server routes.
- Database changes are forward-only migrations. Do not infer that a development or test schema change has been applied to production.

## Replit artifacts

| Artifact | Purpose | Development command |
| --- | --- | --- |
| `stepup` | Main therapist web application | `pnpm --filter @workspace/stepup run dev` |
| `api-server` | Express API used by the applications | `pnpm --filter @workspace/api-server run dev` |
| `stepup-school-clinic` | Separate school and clinic management workspace | `pnpm --filter @workspace/stepup-school-clinic run dev` |
| `stepup-mobile` | Expo mobile application | `pnpm --filter @workspace/stepup-mobile run dev` |
| `stepup-pitch-deck` | StepUp presentation deck | `pnpm --filter @workspace/stepup-pitch-deck run dev` |
| `stepup-promo-video` | Animated StepUp promotional video | `pnpm --filter @workspace/stepup-promo-video run dev` |
| `mockup-sandbox` | Component preview sandbox | `pnpm --filter @workspace/mockup-sandbox run dev` |

Each artifact's `.replit-artifact/artifact.toml` is the source of truth for its preview path and port, and for production build/run behavior where configured. The root `.replit` selects Autoscale and defines workspace workflows; the API artifact is a long-running HTTP service.

## Install, typecheck, build, and test

- Install dependencies: `pnpm install --frozen-lockfile`
- Full workspace typecheck: `pnpm run typecheck`. It builds referenced shared libraries first; prefer it over an isolated artifact typecheck in a fresh checkout.
- Full sequential workspace build: `pnpm run build`. Builds use workspace concurrency one because Expo watches sibling artifact output.
- Targeted artifact builds:
  - API: `pnpm --filter @workspace/api-server run build`
  - Main web app: `pnpm --filter @workspace/stepup run build`
  - School/clinic app: `pnpm --filter @workspace/stepup-school-clinic run build`
  - Mobile app: `pnpm --filter @workspace/stepup-mobile run build`
  - Pitch deck: `pnpm --filter @workspace/stepup-pitch-deck run build`
  - Promo video: `pnpm --filter @workspace/stepup-promo-video run build`
  - Mockup sandbox: `pnpm --filter @workspace/mockup-sandbox run build`
- Main web unit tests: `pnpm --filter @workspace/stepup test`
- School/clinic unit tests: `pnpm --filter @workspace/stepup-school-clinic test`
- Mobile unit tests: `pnpm --filter @workspace/stepup-mobile test`
- API unit tests without integration, external health probes, or real-AI suites: `pnpm --filter @workspace/api-server exec node scripts/run-vitest.mjs --exclude '**/*.integration.test.ts' --exclude '**/*.e2e.test.ts' --exclude 'test/health-comprehensive.test.ts'`
- API generated-library validation: `pnpm --filter @workspace/api-server run library:check`
- Validate the slide deck: `pnpm --filter @workspace/stepup-pitch-deck run validate-slides`
- Root checks: `pnpm run check:types-react`, `pnpm run check:stepup`, and `pnpm run release:gate`.

GitHub CI in `.github/workflows/ci.yml` runs the workspace typecheck, main web tests, generated-library checks, API tests excluding integration/E2E suites, and school/clinic tests. Isolated Supabase integration tests and the synthetic real-AI annual-plan E2E run only through manually selected workflow-dispatch options. The Replit `Project` workflow also starts `ai-smoke`, `types-react-dedup`, `stepup-dashboard`, `release-gate`, and `test-schema-sync`; schema-sync and release checks require the configured isolated test project and should not be treated as ordinary offline unit tests.

For offline API unit tests, leave all four `SUPABASE_TEST_*` variables unset; the test setup rejects a partial isolated-project configuration and integration tests require the complete isolated test configuration. Do not substitute production credentials for offline test values.

## Environment variables

Set secret values through Replit Secrets or the relevant CI secret store. This file lists names and purposes only.

| Core runtime variable | Needed for | Purpose |
| --- | --- | --- |
| `PORT` | API process | HTTP port supplied by the artifact runtime. |
| `NODE_ENV` | Optional runtime mode | Selects development or production behavior. |
| `DATABASE_URL` | API startup | PostgreSQL connection for health and metrics support. |
| `VITE_SUPABASE_URL` | Supabase-backed web and API features | Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | Browser and user-scoped Supabase access | Public/anonymous client key. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server routes performing privileged operations | Server-only key; never expose to browser code or logs. |
| `SESSION_SECRET` | Signed document-delivery and unsubscribe tokens | Secret used to sign and verify tokens. |
| `APP_PUBLIC_URL` | Production email and document links | Canonical application URL. |
| `APP_URL` | Legacy fallback for `APP_PUBLIC_URL` | Alternate canonical application URL. |
| `SCHEDULER_CRON_SECRET` | Scheduled-job endpoint | Protects `/api/internal/run-scheduled-jobs`; configure it before connecting a cron caller. |

| Feature-specific or optional variable | Needed for | Purpose |
| --- | --- | --- |
| `AI_INTEGRATIONS_OPENAI_API_KEY` | AI features | Replit-managed OpenAI integration credential. |
| `AI_INTEGRATIONS_OPENAI_BASE_URL` | AI features | Replit-managed OpenAI integration endpoint. |
| `AI_INTEGRATIONS_OPENAI_FAST_MODEL` | AI features | Optional fast-model override. |
| `AI_INTEGRATIONS_OPENAI_QUALITY_MODEL` | AI features | Optional quality-model override. |
| `AI_DAILY_TOKEN_CAP` | User AI usage limits | Default daily limit: 250,000 tokens per user. |
| `AI_MONTHLY_TOKEN_CAP` | User AI usage limits | Default monthly limit: 2,000,000 tokens per user. |
| `AI_USAGE_TIME_ZONE` | User AI usage limits | Calendar-window timezone; defaults to `Asia/Jerusalem`. |
| `MAIL_FROM` | Application email delivery | Sender identity. |
| `ADMIN_NOTIFICATION_EMAIL` | System-admin notifications | Notification destination. |
| `VITE_GOOGLE_CLIENT_ID` | Google Drive features | Google sign-in client configuration. |
| `VITE_GOOGLE_API_KEY` | Google Drive features | Google API configuration. |
| `META_CAPI_ACCESS_TOKEN` | Meta Conversions API | Server-side integration credential. |
| `SENTRY_DSN` | Error reporting | Enables Sentry reporting. |
| `METRICS_BEARER_TOKEN` | Protected metrics access | Optional bearer-token check. |
| `ALLOWED_ORIGINS` | Production API CORS policy | Explicit browser origins allowed by the API. |
| `TRUST_PROXY_HOPS` | Production API network configuration | Bounded trusted proxy hop count for client IP handling. |
| `DAILY_BRIEFING_SEND_HOUR` | Daily briefing scheduler | Send hour in `Asia/Jerusalem`. |
| `AUTH_BAN_SYNC_PRODUCTION_APPROVED` | Production auth-ban synchronization | Explicit approval guard. |
| `DISABLE_DEV_STARTUP_SIDE_EFFECTS` | Development startup | Controls startup maintenance and recovery work. |
| `EMAIL_DELIVERY_DISABLED` | Tests and controlled development runs | Prevents outbound email. |
| `EMAIL_DELIVERY_TEST_MODE` | Guarded local email tests | Enables test-only email behavior. |
| `EMAIL_DELIVERY_CAPTURE_FILE` | Email browser-smoke tests | Optional local capture path. |
| `AI_LIVE_TESTS_DISABLED` | Test runs | Prevents live AI-provider calls. |
| `STEPUP_PRODUCTION_URL` | Release-gate analytics smoke check | Published StepUp URL. |
| `SUPABASE_TEST_URL` | Supabase integration tests | URL of the isolated test project. |
| `SUPABASE_TEST_PROJECT_REF` | Supabase integration tests | Expected isolated test-project reference. |
| `SUPABASE_TEST_ANON_KEY` | Supabase integration tests | Test-project anonymous key. |
| `SUPABASE_TEST_SERVICE_ROLE_KEY` | Supabase integration tests | Test-project service-role key; never use production credentials here. |
| `SUPABASE_ACCESS_TOKEN` | Test-schema synchronization | Supabase Management API token. |
| `SUPABASE_PRODUCTION_URL` | Test-project isolation guard | Production-project URL used to ensure schema sync targets a different project. |
| `RUN_ANNUAL_WORK_PLAN_REAL_AI_E2E` | Synthetic real-AI E2E test | Explicit opt-in for the live-provider test. |
