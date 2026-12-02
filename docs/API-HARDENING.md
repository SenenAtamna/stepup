# API hardening settings

These behaviours live in `artifacts/api-server` (`src/app.ts`, `src/lib/http-errors.ts`, `src/lib/http-security.ts`, `src/lib/rate-limit.ts`, `src/lib/api-rate-limits.ts`).

## Error responses

Unexpected server errors return a Hebrew message plus a `requestId`. The raw error text (table names, provider messages, user content) is never sent to the client. The error is reported to Sentry and a PII-free `http.unhandled_error` log event carries the same `requestId`, so a user-reported id can be matched to the server log.

New route code should call `respondInternalError(req, res, error, "Hebrew message")` instead of `res.status(500).json({ error: error.message })`.

## Environment variables

| Variable | Purpose | If unset |
| --- | --- | --- |
| `ALLOWED_ORIGINS` | Comma separated browser origins allowed by CORS, for example `https://stepupapp.co,https://clinic.stepupapp.co`. Requests without an `Origin` header (mobile app, server to server) are never blocked. | CORS stays open to every origin (previous behaviour). Set it in production. |
| `TRUST_PROXY` | Number of reverse proxies in front of the API (`1`, `2`), or `true` / `false`. Controls what `req.ip` is, which the rate limiter uses. | `1` when `NODE_ENV=production`, otherwise `false`. |

If `TRUST_PROXY` has too few hops, every user shares the proxy address and shares one rate limit bucket. If it has too many, a client can spoof its address through `X-Forwarded-For`. Check the real hop count of the deployment.

## Rate limits

In-memory and per process, so they bound abuse per instance and are not a global quota.

- All `/api` routes: 600 requests per minute per IP (health and metrics excluded).
- Unauthenticated writes (`POST /api/join-request`, `/resend-confirmation`, `/create-user`, `/organization-join-requests`, and every `/redeem`): 30 per minute per IP.
- Exceeding a limit returns `429`, a Hebrew message, `code: "rate_limited"` and a `Retry-After` header.
- Disabled when `NODE_ENV=test`.

The older per-route limiters in `join-requests.ts`, `create-user.ts` and `meta-events.ts` are unchanged and still apply on top of these.

## Security headers

`X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-DNS-Prefetch-Control`, `X-Permitted-Cross-Domain-Policies`, and HSTS on secure requests. `X-Powered-By` is removed.

## Known remaining risk

`POST /api/join-request` can auto-confirm the new account's email without the user proving they own it (see `threat_model.md`). The rate limits above reduce abuse volume but do not remove that trade-off.

## 400 responses

Some 400 handlers in the school-clinic routes still return `error.message || fallback`. These carry validation text that is meant for the user and were deliberately left alone.
