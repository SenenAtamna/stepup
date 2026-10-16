---
name: Live email test quota
description: Live integration tests create aitest recipients and can consume the shared Resend daily email quota.
---

Live API integration tests use real email delivery paths and generate recipients with an `aitest_` prefix, so repeated smoke or release runs can consume the team's shared daily email quota.

**Why:** The email provider counts test deliveries alongside product emails, which can block welcome, reset, and document-delivery messages for real users.

**How to apply:** Treat generated `aitest_...@stepupapp.co` and `organization_browser_...@stepupapp.co` recipients as test traffic. Any browser smoke test that starts the full API must explicitly disable delivery or use a capture/mock mode; inheriting the shell environment can send to Resend. Prefer mocked delivery for routine tests.