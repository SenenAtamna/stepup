---
name: StepUp auth & test-user seeding
description: How to programmatically sign in / seed confirmed test therapists for StepUp e2e testing.
---

StepUp uses external **Supabase Auth** (not Replit/Clerk). Email/password + Google OAuth.
Login screen accepts a national-ID shorthand that becomes `<id>@stepupapp.co`, or a full email.

**Email confirmation is ENABLED on the Supabase project.** A plain `signup` (anon key) returns a
user but NO session, and password sign-in then fails with `email_not_confirmed`. So you cannot
self-provision a usable login with only the anon key.

**To seed a confirmed test therapist for e2e tests** use the Supabase admin API with the
`SUPABASE_SERVICE_ROLE_KEY` secret:
- `POST {VITE_SUPABASE_URL}/auth/v1/admin/users` with `{ email, password, email_confirm: true }`.
- Then `POST /auth/v1/token?grant_type=password` (anon key) to mint a real user access token.
- Seed `children`/`sessions` rows via PostgREST with the service-role headers.
- **`profiles.is_admin` is protected by a DB trigger** ("רק מנהלים יכולים לשנות סטטוס מנהל"):
  service-role PATCH requests cannot grant admin. For disposable browser fixtures, use an isolated
  profile replacement path only when the live schema permits it; never weaken the trigger or alter
  an existing account.
- Always delete seeded `ai_reports`/`ai_insights`/`intake_chat_messages`/`sessions`/`children`/
  `profiles` rows and the auth user afterward; leave no `verify_*`/`uitest_*` users behind.

**Why:** the AI endpoint enforces auth via the forwarded user token and relies on RLS, so any
real verification needs a genuine confirmed user, not a mock.

**How to apply:** the service-role key is for test/seed scripts AND ONE accepted runtime exception —
the api-server `create-user` route (`POST /api/create-user`). That route is a deliberate "privileged
island": it lazily creates the service-role client only inside the handler, never exports it, derives
caller identity from the forwarded JWT, re-reads `profiles.is_admin` server-side, and forces safe
defaults (`is_admin=false`, `trial`, `null` org) for any non-admin/anonymous caller. It's reachable by
both admin user-creation AND public self-signup. Everywhere ELSE, never wire service-role into runtime —
keep anon key + forwarded user token for RLS.

**Profile email for collaboration fixtures:** explicitly set `profiles.email` to the confirmed auth
user's email before creating private-plan invitations. The invitation route resolves recipients from
`profiles.email`, which may not be populated by the disposable-user setup.

**Why:** a valid auth account can still appear nonexistent to the invitation API when its profile
email is empty.

**How to apply:** when a browser or integration fixture will send collaboration invitations, seed
the profile email alongside the test profession and name.

For admin-only live acceptance, the raw REST response from `auth/v1/admin/generate_link` returns
`action_link` and `hashed_token` at the top level (not under an SDK `properties` object). The action link
is one-time; following it directly with redirects disabled exposes the short-lived implicit-flow session
in the redirect fragment without changing the admin's password.

**Why:** trying to verify the hashed token first consumes the same one-time link, leaving the action-link
fallback unusable.

**How to apply:** use the action link exactly once and parse its redirect fragment without logging token
values; never print generated links or session credentials.

For a raw REST `POST /auth/v1/admin/generate_link`, pass `redirect_to` as a query parameter. The Supabase SDK maps `options.redirectTo` to that query parameter; putting it in the JSON body can be silently ignored, causing a fallback to the test project's Site URL.

**Why:** the generated action link can look valid while pointing to the wrong callback route.

**How to apply:** inspect the generated action link's redirect target before consuming it, and use only an isolated test project's approved callback URL.

Supabase invite/recovery callbacks can arrive at `/auth` with session credentials in the URL hash.
The client must consume the callback first, then immediately remove token/error/code parameters with
`history.replaceState`, while preserving safe context such as `type` and `returnTo`.

**Why:** the published site's analytics tracker can record the current URL, so leaving the callback
hash in the address bar can persist a live access token in analytics data.

**How to apply:** keep callback parsing and URL sanitization together in the web auth route; add a
regression test for implicit hash tokens, PKCE codes, callback errors, and ordinary anchor hashes.

The IEP "הפקת תל"א" button is intentionally disabled until `child.isProfileComplete()` is true;
use "סיכום טיפול" (progress_check) for an ungated AI-generation UI check.

**Seeding schema gotchas (PostgREST):** the `sessions` table stores notes in an `observations`
column (NOT `obs`) and has NO `therapist_id` column (only `child_id`, `date`, `observations`,
`engagement_level`, `goal_areas`, ...). `children` requires `therapist_id`+`name`+`gender`+`age`.
A committed live integration test for the AI endpoint lives at
`artifacts/api-server/test/smart-content.integration.test.ts` (boots the Express app in-process on
an ephemeral port, env-gated `describe.skip` when secrets absent) — reuse its seed/cleanup helpers.

Parallel integration suites must not generate one-time magic links for the same synthetic admin.
Use a unique confirmed admin account per suite in the isolated test project, sign in with its
password, and remove the account during cleanup.

**Why:** generating a new magic link invalidates a prior one, so parallel suites can intermittently
fail authentication before reaching the behavior they are testing.

**How to apply:** create the disposable admin with the test service-role setup, replace only its
trigger-created profile as permitted by the isolated test schema, and clean up the user afterward.
