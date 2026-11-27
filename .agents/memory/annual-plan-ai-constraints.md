---
name: Annual plan AI constraints
description: Prompt and validator alignment for structured annual-plan generation.
---

The annual-plan prompt must state per-field minimum lengths and measurable-indicator thresholds explicitly, using concrete examples that match the output validator.

**Why:** Real model responses can satisfy broad semantic instructions while omitting fields or producing too-short indicators, causing the server to reject an otherwise useful plan.

**How to apply:** When changing annual-plan output validation, update the prompt and synthetic/real-AI E2E checks together; keep validation strict rather than accepting structurally incomplete content.

Real AI runs have also returned syntactically valid JSON that failed different semantic checks across attempts (including missing mediation items, incomplete goal-period arrays, and blank objectives), even after prompt constraints were made explicit.

**Why:** A valid JSON response is not evidence that the full clinical plan contract was satisfied; sending a previously generated or stale DOCX after a failed run would misrepresent the E2E result.

**How to apply:** Treat the final normalized API response—not JSON parsing—as the success boundary. For operational real-AI tests, use bounded schema/correction retries if appropriate, and only deliver the DOCX created by the successful run.
