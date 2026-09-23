---
name: StepUp secure document delivery
description: Security and recovery rules for emailing generated child documents.
---

Email generated documents only as generic StepUp redemption links. Never include child identity, clinical content, attachments, storage paths, raw storage URLs, or permanent signed URLs.

**Why:** Child documents are sensitive, and provider retries or process crashes must not turn one delivery into duplicate emails or reusable bearer access.

**How to apply:** Store only a token hash, require the intended authenticated therapist and current RLS/subscription access, atomically consume the token before returning a very short-lived signed URL, and fail interrupted delivery attempts into an explicit manual retry.

Public email links require `APP_PUBLIC_URL` to be set to the real site URL in every environment that can trigger mail, including development/preview; otherwise development falls back to the Replit `.dev` domain.

**Why:** A therapist can trigger a real email while using the development preview, and a `.dev` link is not the website URL recipients should receive.

**How to apply:** Keep production and development `APP_PUBLIC_URL` aligned with the public site when preview-triggered emails are intentional; never construct recipient links from `REPLIT_DEV_DOMAIN`.

The document route must capture the URL token before redirecting an unauthenticated visitor to login.

**Why:** React's first render can otherwise redirect with an empty `returnTo`, losing the single-use token before authentication completes.

**How to apply:** Gate the auth redirect on a one-time URL/session-storage capture state, then verify the preserved token in a real browser smoke.