# API authentication middleware migration

## Completed in this pass

These five route modules now use the shared `requireAuth` or `requireAdmin`
middleware and read the typed request context instead of repeating their
authentication flow:

- `profile.ts` — `requireAuth`
- `child-files.ts` — `requireAuth`
- `admin-ai-usage.ts` — `requireAdmin`
- `admin-child-counts.ts` — `requireAdmin`
- `admin-organization-manager.ts` — `requireAdmin`

The following five additional modules also use the shared authentication
middleware and typed context, while retaining their distinct authorization
checks:

- `school-clinic.ts` — organization membership, role, assignment, and profession
- `visual-worksheet-docx.ts` — private/organization child access and quotas
- `session-preparation-docx.ts` — child ownership, subscription, and delivery
- `annual-work-plans.ts` — private/organization child access and profession
- `adaptive-session-cycles.ts` — private/organization cycle access

Their business authorization rules remain in place; only the duplicated
identity verification is consolidated.

## Remaining route modules for later migration

The following 27 top-level route modules are mounted by `routes/index.ts` and
still need their route-specific authentication flow reviewed and consolidated
where appropriate:

| Area | Route modules |
| --- | --- |
| Operational/public or mixed access | `health.ts`, `metrics.ts`, `api-docs.ts`, `meta-events.ts`, `public-document-examples.ts`, `pricing-licenses.ts`, `join-requests.ts`, `create-user.ts`, `email-marketing-preferences.ts`, `daily-briefing.ts` |
| Admin and account operations | `admin-subscription.ts`, `admin-users.ts`, `admin-support-messages.ts`, `admin-email-messages.ts`, `admin-therapist-folder.ts`, `admin-organizations.ts`, nested `organization-capabilities.ts` |
| Child and shared-document access | `children.ts`, `document-deliveries.ts`, `child-sharing.ts`, `private-shared-plans.ts`, `session-preparations.ts` |
| Organization access and clinical workflows | `organization-join-requests.ts`, `organization-ecological.ts`, `ai-jobs.ts`, `generate-pdf.ts`, `smart-content/index.ts` |
| Internal service access | `internal-scheduled-jobs.ts` |

The table names 28 remaining route files in total: the 27 top-level modules plus
`organization-capabilities.ts`, which is nested under the organizations router.

## Explicitly public and secret-protected routes

`PUBLIC_ROUTE_ALLOWLIST` is the source of truth for public Express routes:

- `GET /`, `/healthz`, `/healthz/db`, `/healthz/openai`, `/health`
- `GET /openapi.json`
- `POST /meta/page-view`, `/join-request`, `/resend-confirmation`,
  `/email-marketing-unsubscribe`
- `GET` and `POST /daily-briefing-unsubscribe`
- `GET /public/document-examples/:kind`
- `GET /pricing-plans`

Swagger UI is separately listed as `GET /docs/**` because it is mounted as
middleware rather than a route. Document-download redemption endpoints are
not public in the current code; they continue to require user authentication.

`POST /internal/run-scheduled-jobs` is not public and requires the scheduler
secret. `GET /metrics` is not public and requires its bearer token; it returns
401 when the token is missing, invalid, or not configured. Both are listed in
`SECRET_PROTECTED_ROUTE_ALLOWLIST` and tested without secrets.

## Automated audit

`test/route-auth-audit.test.ts` recursively enumerates registered route
methods from `routes/index.ts`, checks the explicit public list, and sends
unauthenticated requests to all other route entries. It separately checks the
scheduler secret, public Swagger mount, and allowlist drift. The test blocks
non-local outbound fetches and uses local-only dummy service configuration.
