---
name: StepUp auth email callback links
description: Where one-time token_hash values travel in signup/recovery emails and how the web app must read and scrub them.
---

Signup and recovery emails put `token_hash` (and `otp_type`) in the query string, not the fragment. The web app must keep reading both query and fragment forms, because emails already sent use the fragment.

**Why:** some mail clients and iOS link handlers drop URL fragments, so links failed silently. Query strings, however, can be recorded by analytics, so an inline script at the top of the web `index.html` moves a query `token_hash` on `/auth` into the fragment before any other script runs, and the auth page scrubs both forms immediately.

**How to apply:** any new auth email link must use the query form; any new analytics or early-loading script must load after that inline guard. Auth error telemetry may send only closed flow and error-code values (strict schema, unknown keys rejected); never send identifiers, tokens, or provider messages.

The signup-verification failure banner has its own state, separate from login form errors. Password-manager autofill fires change events and previously erased the banner and its resend button.
