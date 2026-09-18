---
name: Live AI test cost
description: StepUp live AI integration tests call the managed AI provider and consume billable model tokens.
---

Live AI integration tests are not token-free mocks: they call the real Replit AI Integrations provider and their usage is billed at the provider's public API price through Replit credits.

**Why:** Repeated smoke or release runs can create avoidable AI usage even when the application itself has no new user activity.

**How to apply:** Treat `ai-smoke` and other live smart-content suites as billable operations; use mocked AI for routine checks and run live AI coverage only deliberately.