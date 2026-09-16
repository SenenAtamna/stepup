---
name: StepUp auth recovery links
description: Supabase recovery-link failures can redirect to the site root instead of the app callback.
---

Supabase can redirect an invalid or expired recovery link to the configured site root with an `otp_expired` hash instead of the requested `/auth` callback. The app must recognize that root hash and route it into the recovery screen, while preserving callback-credential cleanup.

**Why:** Live auth logs showed repeated 403 invalid/expired email-link responses, and the production bundle can lag behind source changes until the web artifact is published.

**How to apply:** When changing recovery or invite callbacks, test both `/auth?type=recovery` and the root `#error=access_denied&error_code=otp_expired` shape, then verify the published bundle rather than relying only on the dev preview.