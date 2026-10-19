---
name: StepUp signup admin alerts
description: Keep administrator awareness of new public signups separate from user-facing email.
---

Public signup should create an in-app alert for system administrators. Do not send a separate admin email for this event; the registrant's verification email is an independent flow.

**Why:** The admin signup alert had been removed while reducing emails sent to registrants, leaving the administrator unaware of new signups. The user explicitly requested an in-system alert without email.

**How to apply:** Preserve the new-user notice in the system admin alerts UI and badge when changing signup or verification email behavior. Do not route this alert through Resend.
