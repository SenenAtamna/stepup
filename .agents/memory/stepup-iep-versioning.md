---
name: StepUp IEP (תל"א) yearly versioning & onboarding wizard
description: How StepUp produces structured annual IEPs — wizard-gated, template-driven, goal-approved, DDL-free.
---

StepUp IEPs (תל"א) are annual, versioned, and produced ONLY through a required onboarding
wizard — never auto-fired on add-child.

**Structure:** an `initial_iep` report's `content` has 5 fixed sections, backward-compatible
with the old shape: `summary` (רקע ותקציר), `present_level` (תפקוד נוכחי), `goals[]` (מטרות),
`recommendations[]` (המלצות מקצועיות), `parent_recommendations[]` (המלצות להורים). Old reports
only had summary/goals/recommendations, so all display code must treat present_level &
parent_recommendations as optional.

**Yearly versioning (DDL-free):** there is a unique partial index allowing only ONE active
`type='iep'` per child. On generating a new IEP, the server stamps `content.school_year`
(Aug-rollover helper `getCurrentSchoolYear`, shared client `lib/utils.ts` + server `lib/utils.ts`)
and renames the previously-active row `type='iep'` → `type='iep_archive'`. History = all rows with
type in (iep, iep_archive). `iep_archive` had to be added to the frontend `AIReport` type union and
given its own card typeConfig.
**Why:** keeps one active plan per child while preserving prior years, without a schema migration
(the live DB is DDL-free; `school_year` column only added to the fresh-install sql template).

**Goal approval contract (AI never invents goals):** the wizard's goal step loads a goal bank
filtered by profession+age, the therapist approves/edits a subset, and those are passed as
`approvedGoals` in the generate body. When `approvedGoals` is present the prompt forces the AI to
use them verbatim as the goals list. The wizard refetches reports via react-query keys
`["reports", childId]` and `["child", id]` (NOT "ai-reports").

**Per-therapist default templates (DDL-free):** stored as `therapist_templates` rows with
`child_id = NULL` and `type` in (`iep_default`, `summary_default`); the row `content` is a JSON
string `{template, instructions}`. Server resolves these when no per-child custom template is given:
template → customTemplateContent, instructions → prepended notes. Child-specific templates still use
non-null child_id with type iep/summary, so the NULL-child default rows never collide with existing
`.eq('type','iep').eq('child_id',childId)` queries.

**How to apply:** any change to IEP content shape must stay backward-compatible (optional new
sections); any new generation path must keep the school_year stamp + archive-rename in lockstep, or
two active IEPs can exist. Domain intake configs use `questions[]` (each with its own options) for the
active professions (OT/SLP/EDU/ABA), NOT a flat `domain.options` — render questions-first with options
as fallback (mirror EditChildDialog).
