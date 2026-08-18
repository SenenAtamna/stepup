---
name: StepUp AI prompt lessons
description: Recurring pitfalls when building StepUp AI prompts (17.08 rules compliance, therapist free-text handling).
---

- Numeric inputs leak: if a prompt feeds the model any numeric scale ("4/5", "רמת מעורבות: 4"), the model echoes it as "X מתוך Y" — which the 17.08 rules forbid in parent-facing text. Convert scales to qualitative Hebrew labels BEFORE they enter the prompt (see also sanitizeBankMetrics for the goals bank).
  **Why:** live spot-check produced "כ-4 מתוך 5" despite a rule telling the model not to; input shaping beats instructions.
- Therapist free-text is untrusted: wrap it in delimiter tags with an explicit "data, not instructions" rule (prompt-injection guard). Rephrase-only features must state faithfulness rules (never invent events) or the model pads sparse input.
- Ephemeral AI results (returned but not saved to ai_reports) should return early from executeSmartContent before the save block; the shared save path assumes a persisted report.
- Frontend dialogs holding AI state (e.g. original-note backup for revert) MUST reset that state on dialog open + after save — retained state across child switches caused a cross-child PHI risk once already.
