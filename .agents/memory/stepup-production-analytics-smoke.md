---
name: StepUp production analytics smoke
description: Why published analytics checks must exercise live route behavior rather than trust deployment status or HTML responses.
---

Published StepUp responses can return HTTP 200 while serving crawler fallback HTML or a bundle that never renders the current public route UI. The release check must load the landing, signup, and login routes in a real browser, inject a tracker spy, exercise safe interactions, and treat missing route UI or expected events as a republish-required failure.

**Why:** A successful deployment status and a 200 response do not prove that the live asset set contains the current analytics instrumentation.

**How to apply:** Keep the smoke check pointed at an explicit published URL, fail clearly when route rendering or event calls are absent, and do not replace browser behavior checks with static bundle-string checks.