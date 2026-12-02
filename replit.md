# StepUp

StepUp is a Hebrew-language SaaS for therapists and school-clinic organizations: child profiles, session preparation, treatment plans, documents, calendar, daily briefing emails and admin tooling.

## Run & Operate

- `pnpm install` — install all workspace packages (pnpm only; npm and yarn are rejected)
- `pnpm --filter @workspace/api-server run dev` — run the API server
- `pnpm --filter @workspace/stepup run dev` — run the therapist web app
- `pnpm run typecheck` — typecheck libs and all artifacts
- `pnpm --filter @workspace/api-server run test` — API tests (integration suites skip without `SUPABASE_TEST_*`)
- `pnpm --filter @workspace/stepup exec vitest run` — web tests (needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`)
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm run release:gate` — full pre-release gate (see `docs/CI.md` for what CI runs instead)
- See `docs/API-HARDENING.md` for `ALLOWED_ORIGINS`, `TRUST_PROXY` and rate limits

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5 (`artifacts/api-server`), Supabase (Auth, Postgres with RLS, Storage) accessed via `@supabase/supabase-js`
- Web: React 19 + Vite 7 + wouter (`artifacts/stepup`, `artifacts/stepup-school-clinic`), mobile: Expo (`artifacts/stepup-mobile`)
- Tests: vitest
- Shared libs in `lib/` (API spec and generated clients, catalog, db package)

## Where things live

- `artifacts/api-server/src/routes` — HTTP routes; `src/lib` — shared server logic
- `supabase/migrations` — database schema and RLS policies (source of truth)
- `lib/api-spec` — OpenAPI spec; generated clients live in `lib/api-client-react` and `lib/api-zod`
- `attached_assets/*.txt` — read at runtime by the ecological knowledge module; do not delete
- `docs/` — operational and product documents; `threat_model.md` — security notes

## Gotchas

- There is no global auth middleware: every route that needs a user must verify the caller itself.
- Daily briefing and admin email campaigns run on in-process timers, which do not run when the host scales to zero.
- Server 500 responses must not contain raw error text; use `respondInternalError`.

## User preferences

- Treat requirements and guidance the user sends for this project as lasting rules, not one-off requests. Update the relevant source files and all dependent application, generation, export, and test code.
- Keep all user-facing StepUp wording in Hebrew; do not use English terms in the interface.
- Build child-profile UI as presentational components under `artifacts/stepup/src/components/child-profile/` and use them in both private and organization profiles. Keep data hooks, loading, and organization RBAC separate in their page containers and server routes.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
