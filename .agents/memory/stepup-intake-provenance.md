---
name: StepUp intake provenance
description: Why migration-free questionnaire markers must preserve profession provenance and handle older notes neutrally.
---

Questionnaire answers and categorized notes stored in shared legacy slots must carry profession provenance. If provenance is missing, keep the content visible and recoverable as an unclassified historical therapist observation; never silently assign it to the current profession.

**Why:** The same six storage slots are reused by multiple discipline-specific questionnaires. A therapist profession change could otherwise relabel another discipline’s selections or notes as current-profession evidence, while simply hiding older marker formats would cause effective data loss.

**How to apply:** Qualify all new category-note markers by profession, validate answer IDs/options against the selected questionnaire, preserve foreign markers unchanged, and expose unqualified legacy notes in a neutral historical area and neutral AI evidence section.