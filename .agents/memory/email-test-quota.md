---
name: Live email test quota
description: Live integration tests create aitest recipients and can consume the shared Resend daily email quota.
---

Live API integration tests use real email delivery paths and generate recipients with an `aitest_` prefix, so repeated smoke or release runs can consume the team's shared daily email quota.

**Why:** The email provider counts test deliveries alongside product emails, which can block welcome, reset, and document-delivery messages for real users.

**How to apply:** Treat `aitest_...@stepupapp.co` messages in the provider log as test traffic; avoid rerunning live email-producing suites near the quota limit and prefer mocked email delivery for routine tests.