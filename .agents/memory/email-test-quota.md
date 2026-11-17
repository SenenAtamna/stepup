---
name: Live email test quota
description: Live integration tests create aitest recipients and can consume the shared Resend daily email quota.
---

Live API integration tests use real email delivery paths and generate recipients with an `aitest_` prefix, so repeated smoke or release runs can consume the team's shared daily email quota.

**Why:** The email provider counts test deliveries alongside product emails, which can block welcome, reset, and document-delivery messages for real users.

**How to apply:** Treat generated `aitest_...@stepupapp.co` and `organization_browser_...@stepupapp.co` recipients as test traffic. Any browser smoke test that starts the full API must explicitly disable delivery or use a capture/mock mode; inheriting the shell environment can send to Resend. Prefer mocked delivery for routine tests.

For document-delivery browser smoke, email capture must be isolated from startup recovery: the API can pick up unrelated pending deliveries from the shared test project and overwrite a single capture file with a different token. Give each run its own capture file, verify the recipient belongs to the fixture, and disable background delivery recovery only in non-production test mode; keep the explicit retry route active so the smoke still exercises delivery.

**Why:** A mismatch between the captured link token and the smoke fixture can be caused by another pending test delivery, not by the document token implementation.

**How to apply:** When a captured email fails the token assertion, check recipient and startup workers before changing token generation or production delivery logic.