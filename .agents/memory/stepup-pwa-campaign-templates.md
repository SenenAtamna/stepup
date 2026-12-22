---
name: PWA campaign templates
description: How reusable PWA email templates fit into StepUp's existing consent-gated campaign flow.
---

Store a fixed email-template identity in the existing campaign draft without exposing it in the admin editor. For the PWA invite, a private prefix in the saved body identifies the preset; the server only recognizes the exact canonical draft and strips the prefix from API responses. Keep immediate and scheduled delivery on the existing campaign path so they both recheck eligibility, generate recipient-specific unsubscribe links, and use campaign idempotency.

**Why:** This preserves reusable templates without introducing a new production schema migration or bypassing the safeguards used by StepUp campaign sends.

**How to apply:** Keep template identity server-owned, hide any internal marker from UI/API content, reject altered preset content at send time, and update both immediate and scheduled dispatch when adding template-specific rendering.
