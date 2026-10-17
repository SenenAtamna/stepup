---
name: StepUp confirmation resend privacy
description: Privacy and cooldown requirements for public email-confirmation resend flows.
---

Public confirmation-resend endpoints must return account-neutral success and error messages. Provider errors should be normalized, and throttling should not depend on whether an account exists.

**Why:** Distinct responses can reveal whether an email address has a StepUp account, even when the user-facing screen tries to hide it.

**How to apply:** For any signup or recovery resend flow, normalize server responses before returning them to anonymous clients, and apply server-side limits keyed to the request email and source IP.
