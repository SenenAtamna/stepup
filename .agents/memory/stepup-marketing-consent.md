---
name: StepUp marketing email consent
description: Rules for voluntary StepUp promotional email and unsubscribe behavior.
---

StepUp promotional email requires each user’s explicit opt-in. Existing accounts are not enrolled automatically. Marketing consent is separate from Meta tracking consent and from essential account messages.

**Why:** Recipients need a clear choice, and the application must not infer permission to send marketing from account creation or unrelated tracking preferences.

**How to apply:** Keep new preferences off by default; let signed-in users opt in or out; have the server recheck consent immediately before sending; include a working unsubscribe path; and use a dedicated, isolated Supabase test project for database-writing tests.
