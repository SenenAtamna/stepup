---
name: StepUp marketing email consent
description: Rules for voluntary StepUp promotional email and unsubscribe behavior.
---

StepUp promotional email requires each user’s explicit opt-in. Existing accounts are not enrolled automatically. Marketing consent is separate from Meta tracking consent and from essential account messages.

**Why:** Recipients need a clear choice, and the application must not infer permission to send marketing from account creation or unrelated tracking preferences.

**How to apply:** Keep new preferences off by default; let signed-in users opt in or out; have the server recheck consent immediately before sending; include a working unsubscribe path; and use a dedicated, isolated Supabase test project for database-writing tests.

Scheduled campaigns must be claimed by the application worker and re-check consent at dispatch; do not hand delayed delivery to the email provider.

**Why:** Provider-side scheduling cannot re-check whether a recipient opted out between scheduling and delivery.

**How to apply:** Persist scheduled recipient hashes, revalidate each recipient immediately before sending, and keep retries idempotent and cancellable.

The current single-row preference schema stores the active consent state, not a complete event ledger. Resubscribing sets `is_subscribed = true`, clears `unsubscribed_at`, and refreshes the consent and update timestamps.

**Why:** The user repeatedly requested that renewed consent reset the active opt-out marker; email marketing consent remains separate from service-message consent.

**How to apply:** Treat the preference row as current state rather than historical proof of every change; use a forward-only append-only consent event table if a complete audit trail is later required.
