---
name: StepUp subscription gating
description: Fail-closed subscription entitlement policy across api-server, web, and mobile; data-boundary enforcement approach
---

Rule: once a user is authenticated, subscription/entitlement checks must FAIL CLOSED on every tier — a lookup error, exception, or missing profile row denies access (distinct "unverified" outcome); only a positively verified status admits, and stale or pending states must never render protected content during auth transitions. Admins and payment_exempt users are never blocked. Async job polling must re-check entitlement on every poll, not just at job creation.

**Why:** client-side RLS ownership does not enforce subscription entitlement, so any fail-open path is a real access-control gap; code review rejects fail-open entitlement gates and unguarded poll endpoints that leak paid results after revocation.

**How to apply:** gate protected routes globally (not per-page), gate data queries on verified entitlement, and keep the decision logic in pure, unit-tested functions with route-level regression tests for the failure paths.

Rule: the public/default entitlement is a permanent `free` account with one active patient and no expiry; paid and legacy trial statuses remain admin-managed exceptions, and every gate must treat `free` as allowed without consulting an expiry date.

**Why:** StepUp is intentionally open to everyone without payment while retaining the existing admin controls for exceptional accounts.

**How to apply:** new self-signups and existing non-admin profiles use `free`; keep the single-patient limit enforced in both server RPCs and client copy, and preserve billing history when converting existing accounts.

Rule: approval of a public join request must preserve the permanent free entitlement (`free`, no expiry, `unpaid`, and null payment fields); only a passwordless invitation may contain a provider link for the new user to choose a password.

**Why:** the old manager flow retained paid/trial fields and described a temporary password even though public accounts no longer require payment and self-registered users already chose their password.

**How to apply:** normalize approval fields on the server, force pending-account activation through the same free policy, and keep welcome emails credential-free; use the Supabase invitation template only for accounts created without a password.

Rule: `subscription_expires_at` is an entitlement boundary in addition to the stored status; date-only admin values remain valid through their calendar day, while timestamp values are compared exactly. Auth-ban synchronization should run periodically as well as at startup.

**Why:** a trial can expire while its stored status still says `trial`, and an auth ban alone does not invalidate already-issued JWTs for direct Supabase access.

**How to apply:** every server/client gate must evaluate the expiration date, and paid renewals must calculate a new future expiration before unbanning the user.

Rule: when entitlement policy changes, update both the generated SQL setup and a forward Supabase migration; otherwise the API RPC and restrictive RLS gate can disagree, letting creation succeed while a fresh dashboard query returns no rows.

**Why:** live verification exposed that a stale migration still excluded permanent `free` profiles even though the current SQL template and child-creation RPC allowed them.

**How to apply:** keep the free-account case explicit in every database-backed subscription gate and include a live create-then-refresh regression in the release checks.

**Data-boundary enforcement (Supabase):** a Supabase auth ban blocks new logins immediately but does NOT invalidate already-issued access JWTs for PostgREST — those remain valid until TTL. Fully closing the gap requires RESTRICTIVE RLS policies in the live database; DDL cannot be applied with API keys (service-role/secret keys are PostgREST-only) — it needs a Supabase personal access token (`sbp_...`) via the Management API, or the dashboard SQL Editor.

**Cross-service consistency:** the profile status and the auth ban live in different services with no shared transaction. Order operations to fail closed with compensation: ban before profile update (roll back ban if profile write fails); unban after profile update (roll back profile if unban fails).

**Admin authorization:** ONLY from the DB-backed admin flag in profiles. `user_metadata.is_admin` is client-editable and must never be used as an authorization source.
