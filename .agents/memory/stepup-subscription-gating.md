---
name: StepUp subscription gating
description: Fail-closed subscription entitlement policy across api-server, web, and mobile; data-boundary enforcement approach
---

Rule: once a user is authenticated, subscription/entitlement checks must FAIL CLOSED on every tier — a lookup error, exception, or missing profile row denies access (distinct "unverified" outcome); only a positively verified status admits, and stale or pending states must never render protected content during auth transitions. Admins and payment_exempt users are never blocked. Async job polling must re-check entitlement on every poll, not just at job creation.

**Why:** client-side RLS ownership does not enforce subscription entitlement, so any fail-open path is a real access-control gap; code review rejects fail-open entitlement gates and unguarded poll endpoints that leak paid results after revocation.

**How to apply:** gate protected routes globally (not per-page), gate data queries on verified entitlement, and keep the decision logic in pure, unit-tested functions with route-level regression tests for the failure paths.

**Data-boundary enforcement (Supabase):** a Supabase auth ban blocks new logins immediately but does NOT invalidate already-issued access JWTs for PostgREST — those remain valid until TTL. Fully closing the gap requires RESTRICTIVE RLS policies in the live database; DDL cannot be applied with API keys (service-role/secret keys are PostgREST-only) — it needs a Supabase personal access token (`sbp_...`) via the Management API, or the dashboard SQL Editor.

**Cross-service consistency:** the profile status and the auth ban live in different services with no shared transaction. Order operations to fail closed with compensation: ban before profile update (roll back ban if profile write fails); unban after profile update (roll back profile if unban fails).

**Admin authorization:** ONLY from the DB-backed admin flag in profiles. `user_metadata.is_admin` is client-editable and must never be used as an authorization source.
