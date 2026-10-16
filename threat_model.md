# Threat Model

## Project Overview

StepUp is a Hebrew-language SaaS for therapists/educators managing pediatric patients ("children"), treatment plans (תל"א / IEP), reports, and session preparation, with AI-assisted document generation. It is a pnpm monorepo:

- **artifacts/api-server** — Express 5 backend (Node 24, TypeScript), mounted at `/api`, port 5000. Primary trust-enforcement layer.
- **artifacts/stepup** — React web client.
- **artifacts/stepup-mobile** — Expo/React Native client (+ a zero-dep static file server `server/serve.js`).
- Other artifacts (pitch-deck, promo-video, school-clinic, mockup-sandbox) are presentational/dev surfaces.

Backend: Supabase (Postgres + Auth + Storage) with Drizzle. Deployed on Replit autoscale at https://stepupapp.co (public visibility). Email via an external provider (MAIL_FROM/Resend-style).

## Assets

- **Patient (child) records** — names, ages, diagnoses, reports, session notes, generated IEP/תל"א documents. Sensitive, quasi-medical PII.
- **Therapist accounts & profiles** — credentials (Supabase Auth), license numbers, id numbers, subscription/billing state.
- **Organization / school-clinic data** — memberships, join codes, manager roles, cross-therapist patient folders.
- **Billing & subscription state** — subscription_status, payment records, billing_history, multi-patient upgrade requests.
- **Application secrets** — `SUPABASE_SERVICE_ROLE_KEY` (full RLS bypass), mail provider key, DB URL. Anon key and Google client id are public by design.

## Trust Boundaries

- **Browser/mobile → API server** — every request untrusted; authenticated via Supabase JWT in the `Authorization` header.
- **API server → Supabase** — two modes:
  - *caller client* (anon key + user JWT): queries execute under **Row-Level Security** as that user. Safe for self-service because RLS scopes rows.
  - *service-role client* (`SUPABASE_SERVICE_ROLE_KEY`): **bypasses RLS**. Must be gated by an explicit DB-backed `is_admin` check or strictly filtered to the caller's own id / owned objects.
- **Public ↔ authenticated** — only `/api/health`, `/api/join-request`, and token-redemption document-delivery endpoints are meant to be reachable unauthenticated.
- **User ↔ admin / org-manager** — `is_admin` (profiles column) and `organization_memberships.organization_role = 'manager'` separate privilege. Admin status is always read server-side from the DB, never from JWT `user_metadata`.

## Scan Anchors

- **Production entry points**: `artifacts/api-server/src/routes/*` (46 route files, registered in `routes/index.ts`). No global auth middleware — each handler authenticates itself.
- **Highest-risk code**: any route using the service-role client. Admin routes (`admin-*.ts`) and self-service routes that use service-role (`profile.ts`, `join-requests.ts`, `children.ts`). Token flows: `child-sharing.ts`, `document-deliveries.ts`, `lib/document-delivery-security.ts`.
- **Public surfaces**: `/api/health`, `POST /api/join-request` (public signup, backs `stepup/src/pages/Join.tsx`), document-delivery token redemption.
- **Authz helpers**: `admin-catalog.ts` (`parseTherapistProfileUpdate` allow-list mass-assignment guard; `profileFieldsFromInvite`/`permanentFreeAccountFields` force self-signup to free/non-admin), per-route `isAdmin()`/`requireAdmin()`.
- **Dev-only / ignore unless proven reachable**: `.migration-backup/`, `artifacts/mockup-sandbox`, `artifacts/stepup-pitch-deck`, `artifacts/stepup-promo-video`, `scripts/`, `*.test.ts`.
- **Confirmed non-findings**: all SAST "hardcoded secret" hits are Supabase **anon** JWTs (role `anon`) — public by design. `stepup-mobile/server/serve.js` path traversal is guarded (`path.normalize` + `filePath.startsWith(STATIC_ROOT)` 403).

## Threat Categories

### Spoofing / Authentication
Public signup (`POST /api/join-request`) creates accounts with `email_confirm: true` and no email-ownership verification — see finding `C-join-request-no-email-verification` (account squatting / spam; constrained to free, non-admin accounts). All other sensitive endpoints correctly validate the JWT via `caller.auth.getUser()` before acting. Admin status is read from the DB, not from client-controlled JWT metadata.

### Tampering / Elevation of Privilege
Service-role usage is the central risk. Reviewed admin and self-service routes enforce DB-backed `is_admin` checks (e.g. `admin-subscription.ts`, `admin-therapist-folder.ts`, `join-requests.ts` admin actions) or allow-list field guards (`profile.ts` via `parseTherapistProfileUpdate`, which rejects `is_admin`/subscription/payment fields). Self-signup entitlement is forced server-side (`profileFieldsFromInvite`). No mass-assignment of privileged fields was found. **Guarantee:** every service-role data access MUST be preceded by `is_admin`/ownership verification; subscription, payment, organization, and `is_admin` fields MUST remain admin-only.

### Information Disclosure / Broken Object-Level Authorization
Child/report reads, file access, and signed-URL issuance use the caller (RLS) client or re-verify child/report ownership before using the service-role client (reviewed in child-files, children, generate-pdf, session-preparations, smart-content). Sharing and document-delivery tokens are cryptographically random (32-byte) or HMAC-SHA256, stored as SHA-256 hashes, expire (~7 days), are single-use, and bind redemption to recipient identity/email. **Guarantee:** any lookup by a request-supplied object id MUST be scoped to the caller's ownership/membership (RLS) or re-checked server-side.

### Denial of Service
`/api/join-request` has a best-effort in-memory per-IP rate limit (8/min) but it is bypassable via IP rotation and does not bound account creation globally. AI generation and PDF/docx endpoints bind jobs to the therapist and recheck access; consider cost/abuse monitoring.
