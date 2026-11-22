---
name: StepUp auth recovery links
description: Supabase recovery-link failures can redirect to the site root instead of the app callback.
---

Supabase can redirect an invalid or expired recovery link to the configured site root with an `otp_expired` hash instead of the requested `/auth` callback. The app must recognize that root hash and route it into the recovery screen, while preserving callback-credential cleanup.

**Why:** Live auth logs showed repeated 403 invalid/expired email-link responses, and the production bundle can lag behind source changes until the web artifact is published.

**How to apply:** When changing recovery or invite callbacks, test both `/auth?type=recovery` and the root `#error=access_denied&error_code=otp_expired` shape, then verify the published bundle rather than relying only on the dev preview.

For admin-initiated WhatsApp password resets, send a StepUp-owned `/auth?type=recovery#token_hash=...` URL built from Supabase's `generateLink().properties.hashed_token`, then verify it with `auth.verifyOtp({ type: "recovery", token_hash })`. Capture the fragment before sanitizing it from browser history.

**Why:** Plain-text WhatsApp messages cannot hide a raw provider URL behind link text. A branded fragment-based link keeps the provider domain out of the message and prevents the one-time token from being sent in the HTTP request to the app server.

**How to apply:** Keep this path limited to admin WhatsApp recovery. Preserve the existing Supabase action link for email, and ensure auth URL sanitization removes the one-time `token_hash` immediately after the client captures it.