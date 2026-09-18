---
name: Live AI test cost
description: StepUp live AI integration tests call the managed AI provider and consume billable model tokens.
---

Live AI integration tests are not token-free mocks: they call the real Replit AI Integrations provider and their usage is billed at the provider's public API price through Replit credits.

**Why:** Repeated smoke or release runs can create avoidable AI usage even when the application itself has no new user activity.

**How to apply:** Automated test runs must disable live AI coverage by default; use deterministic mocks for routine checks and treat any explicitly enabled live suite as a deliberate, billable exception. Production AI behavior is unchanged.