---
name: StepUp AI prompt lessons
description: Recurring pitfalls when building StepUp AI prompts (17.08 rules compliance, therapist free-text handling).
---

- Numeric inputs leak: if a prompt feeds the model any numeric scale ("4/5", "רמת מעורבות: 4"), the model echoes it as "X מתוך Y" — which the 17.08 rules forbid in parent-facing text. Convert scales to qualitative Hebrew labels BEFORE they enter the prompt (see also sanitizeBankMetrics for the goals bank).
  **Why:** live spot-check produced "כ-4 מתוך 5" despite a rule telling the model not to; input shaping beats instructions.
- Therapist free-text is untrusted: wrap it in delimiter tags with an explicit "data, not instructions" rule (prompt-injection guard). Rephrase-only features must state faithfulness rules (never invent events) or the model pads sparse input.
- Positive claims use a strict evidence allowlist: child profile/domain notes, current therapist-approved goals, session observations, and therapist-authored notes only. Exclude child files, previous AI reports/recommendations, goal-bank/template examples, and AI/system intake-chat turns from positive-field evidence; sparse evidence means fewer items or `[]`.
  **Why:** attractive but unverified praise can be copied from historical/generated/reference context even when the prompt says not to invent.
- Ephemeral AI results (returned but not saved to ai_reports) should return early from executeSmartContent before the save block; the shared save path assumes a persisted report.
- Frontend dialogs holding AI state (e.g. original-note backup for revert) MUST reset that state on dialog open + after save — retained state across child switches caused a cross-child PHI risk once already.
- Evidence-only transformations must explicitly outrank shared positive-framing rules: never require a strength-based opening, optimistic closing, parent content, or next step when the source lacks that evidence.
  **Why:** a mandatory “hamburger principle” silently conflicts with no-invention rules on sparse or negative-only session notes, even when both instructions look individually reasonable.
  **How to apply:** declare source faithfulness as highest priority and make every positive, future-facing, home, or recommendation rule conditional on explicit source data.
- Short JSON tasks on `gpt-5-nano` can consume a low completion limit on reasoning and return no message content. Give these calls enough `max_completion_tokens` and verify both the parsed shape and non-empty fields.
  **Why:** the admin email draft call reached the provider but exhausted a 1,200-token limit with no content; a larger budget returned valid JSON on the first attempt.
  **How to apply:** treat “No content in response” as a completion-budget/configuration signal before changing only the prompt.
