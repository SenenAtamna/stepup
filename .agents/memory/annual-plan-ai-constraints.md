---
name: Annual plan generation and lifecycle safeguards
description: Structured annual-plan quality rules and the single-active-plan lifecycle.
---

The annual-plan prompt must state per-field minimum lengths and measurable-indicator thresholds explicitly, using concrete examples that match the output validator.

**Why:** Real model responses can satisfy broad semantic instructions while omitting fields or producing too-short indicators, causing the server to reject an otherwise useful plan.

**How to apply:** When changing annual-plan output validation, update the prompt and synthetic/real-AI E2E checks together; keep validation strict rather than accepting structurally incomplete content.

Real AI runs have also returned syntactically valid JSON that failed different semantic checks across attempts (including missing mediation items, incomplete goal-period arrays, and blank objectives), even after prompt constraints were made explicit.

**Why:** A valid JSON response is not evidence that the full clinical plan contract was satisfied; sending a previously generated or stale DOCX after a failed run would misrepresent the E2E result.

**How to apply:** Treat the final normalized API response—not JSON parsing—as the success boundary. For operational real-AI tests, use bounded schema/correction retries if appropriate, and only deliver the DOCX created by the successful run.

Strict JSON Schema output can still pass parsing while failing semantic requirements such as complete period objectives, minimum list counts, and practical guidance. A single correction needs the full collected validation issue list and exact goal/period locations; if it still fails, stop and do not use an older generated document.

**Why:** A live annual-plan run with strict structured output and one targeted correction still returned a semantically incomplete plan, despite valid JSON on both calls.

**How to apply:** Keep the correction bounded, aggregate independent validation failures before retrying, and treat failed real-AI E2E as a hard stop for DOCX delivery rather than extending retries or relaxing clinical checks.

Represent annual support progression with a strict `supportLevel` enum (`full` → `partial` → `independent`) and validate numbered-session goal/period assignments against the server-owned outline; do not gate Hebrew content on fixed lexical matches.

**Why:** Equivalent Hebrew mediation and activity wording can be clinically appropriate while missing a hand-picked keyword list; explicit structural fields preserve progression and ownership without false 503s.

**How to apply:** Keep non-empty, distinct period content checks, but use canonical enums and server-assigned indices for progression and mapping. Do not treat model self-description as proof that free text is clinically correct.

Annual work plans have no daily per-child generation quota; the visual-worksheet quota remains separate.

**Why:** Annual plans are staged documents created when needed during the year, so combining them with the daily worksheet cap can block legitimate plan updates.

**How to apply:** Do not reintroduce daily quota checks or quota counters into annual-plan generation. Historical annual-plan usage records must not reduce the separate visual-worksheet allowance.

Allow only one active annual plan per child, profession, and exact private or organization scope. Once present, mid-year changes belong in the adaptive session cycle; keep the existing plan viewable and downloadable rather than replacing it.

**Why:** The user requires mid-year adjustments to build on the approved yearly plan instead of creating a competing plan; the database also enforces a unique active-plan row per scope.

**How to apply:** Check for an active plan before private AI generation and before scoped plan insertion; fail closed if that check is unavailable, return 409 on an existing-plan or unique-index conflict, and never cross private/organization scope boundaries.
