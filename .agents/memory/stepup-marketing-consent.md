---
name: StepUp marketing email consent
description: Rules for voluntary StepUp promotional email and unsubscribe behavior.
---

StepUp promotional email requires each user’s explicit opt-in. Existing accounts are not enrolled automatically. Marketing consent is separate from Meta tracking consent and from essential account messages.

**Why:** Recipients need a clear choice, and the application must not infer permission to send marketing from account creation or unrelated tracking preferences.

**How to apply:** Keep new preferences off by default; let signed-in users opt in or out; have the server recheck consent immediately before sending; include a working unsubscribe path; and use a dedicated, isolated Supabase test project for database-writing tests.

The current single-row preference schema can preserve the latest opt-in and opt-out timestamps, but it is not a complete event ledger. When resubscribing, retain the previous `unsubscribed_at` value instead of clearing it.

**Why:** The opt-in timestamp and source must remain separate from service-message consent, and a full history table was not part of the no-Live-migration implementation.

**How to apply:** Describe stored timestamps as the most recent events; use a forward-only migration for an append-only consent event history if a complete audit trail is required.
