---
name: Annual plan AI constraints
description: Prompt and validator alignment for structured annual-plan generation.
---

The annual-plan prompt must state per-field minimum lengths and measurable-indicator thresholds explicitly, using concrete examples that match the output validator.

**Why:** Real model responses can satisfy broad semantic instructions while omitting fields or producing too-short indicators, causing the server to reject an otherwise useful plan.

**How to apply:** When changing annual-plan output validation, update the prompt and synthetic/real-AI E2E checks together; keep validation strict rather than accepting structurally incomplete content.
