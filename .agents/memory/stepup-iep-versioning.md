---
name: StepUp IEP (תל"א) yearly versioning & onboarding wizard
description: How StepUp produces structured annual IEPs — wizard-gated, template-driven, goal-approved; yearly archive needs the legacy ai_reports type CHECK constraint dropped.
---

StepUp IEPs (תל"א) are annual, versioned, and produced ONLY through a required onboarding
wizard — never auto-fired on add-child.

**Structure:** an `initial_iep` report's `content` has 5 fixed sections, backward-compatible
with the old shape: `summary` (רקע ותקציר), `present_level` (תפקוד נוכחי), `goals[]` (מטרות),
`recommendations[]` (המלצות מקצועיות), `parent_recommendations[]` (המלצות להורים). Old reports
only had summary/goals/recommendations, so all display code must treat present_level &
parent_recommendations as optional.

**Yearly versioning (NOT actually DDL-free — see warning):** there is a unique partial index allowing
only ONE active `type='iep'` per child. On generating a new IEP, the server stamps `content.school_year`
(Aug-rollover helper `getCurrentSchoolYear`, shared client `lib/utils.ts` + server `lib/utils.ts`)
and renames the previously-active row `type='iep'` → `type='iep_archive'`. History = all rows with
type in (iep, iep_archive). `iep_archive` had to be added to the frontend `AIReport` type union and
given its own card typeConfig.

**WARNING — the "DDL-free" assumption was WRONG.** Older live Supabase DBs carry a legacy
`ai_reports_type_check` CHECK constraint that only allowed the original report types and REJECTS
`iep_archive` (Postgres error 23514). The archive-rename `UPDATE type='iep_archive'` therefore fails;
the new `type='iep'` insert then collides with `unique_iep_per_child`, so the new-year flow silently
saves NOTHING while the UI shows success. The fix is DDL: the sql template now drops that constraint
(`ALTER TABLE ai_reports DROP CONSTRAINT IF EXISTS ai_reports_type_check`), surfaced via the dashboard
SQL_SETUP_SCRIPT — **an admin must run the updated SQL in Supabase or yearly archiving stays broken.**
Also note the live `ai_reports.child_id` is NOT NULL (the template models it nullable), so child-less
`briefing` generations can't be saved — they are best-effort only.
**Why:** keeps one active plan per child while preserving prior years; but the rename depends on the
type column accepting `iep_archive`, which legacy DBs do not without the constraint drop.

**Goal approval contract (AI never owns goal descriptions):** the wizard's goal step loads a goal
bank filtered by profession+age, the therapist approves/edits a subset, and those are passed as
`approvedGoals` in the generate body; preserve every nonblank approved string verbatim at the client
boundary, using trimming only to reject blank entries. Every prompt branch must still show them
verbatim, but prompt wording is not the safety boundary: after successful, salvaged, or fallback
generation, the server must rebuild the goal array to the exact approved count/order/descriptions
before persistence. The model may contribute supporting fields only. **Why:** models can rephrase/add
goals, and an AI-error fallback once dropped the approved list entirely; client-side normalization
could also silently rewrite the therapist's selected source text. The wizard refetches reports via
react-query keys `["reports", childId]` and `["child", id]` (NOT "ai-reports").

**One-click renewal:** "תל"א חדש" opens the wizard directly at a `generate` step when approved goals
already exist (prior active IEP goals or children.yearly_goals); template auto-resolves child template
→ last-used localStorage pref → server default; template/instructions live in a collapsed optional
advanced section. Falls back to the goals step only when no approved goals exist. Generation
auto-starts after a short cancelable countdown (opening advanced options / stop button cancels).
Lesson: never fire the auto-start from inside a setState updater — trigger it from an effect that
re-checks the armed flag, so a cancel landing in the same render batch always beats the timer.

**Browser-local wizard drafts:** draft identity is user + child + profession + school year, but NOT
the flow's starting step. Keep raw per-category note text in the draft/UI and only serialize marked
notes when the profile is explicitly saved. Draft persistence must remain separate from the pending
AI generation record; a restored generate step must never re-arm automatic generation.
**Why:** saving the profile can make the next page load enter at `goals` instead of `profile`, so a
start-step key would strand the real draft. Per-keystroke note serialization trims trailing spaces,
and combining draft state with pending-job state risks duplicate plans after reload.
**How to apply:** any new wizard field belongs in the versioned draft payload; clear drafts on explicit
discard, successful finish, and sign-out, and re-check discard state inside delayed autosave callbacks.

**Per-therapist default templates (DDL-free):** stored as `therapist_templates` rows with
`child_id = NULL` and `type` in (`iep_default`, `summary_default`); the row `content` is a JSON
string `{template, instructions}`. Server resolves these when no per-child custom template is given:
template → customTemplateContent, instructions → prepended notes. Child-specific templates still use
non-null child_id with type iep/summary, so the NULL-child default rows never collide with existing
`.eq('type','iep').eq('child_id',childId)` queries.

**3-per-year period limit:** each school year allows at most one IEP per period
(`beginning`/`mid`/`end`, inferred from month when absent — util mirrored client
`iep-period.ts` / server smart-content). The server 409s with code
`period_exists` (Hebrew message in `error`) if an `iep` OR `iep_archive` row
already has the same `content->>school_year` + period, even with force=true.
Period + `period_label` are stamped on save. TOCTOU race accepted (no DDL).

**Archive-rename hardening:** PostgREST UPDATEs blocked by RLS or matching 0
rows return NO error — success must be confirmed via `.select("id")` returning
a row, never by absence of error. The rename retries 2x with the user client,
then falls back to service-role (safe: ownership already proven by the
RLS-scoped fetch of the active IEP), else returns a clean Hebrew
`archive_failed` error BEFORE the insert (previously a transient failure caused
a duplicate-key 500 that lost the whole AI generation).

**How to apply:** any change to IEP content shape must stay backward-compatible (optional new
sections); any new generation path must keep the school_year stamp + archive-rename in lockstep, or
two active IEPs can exist. Domain intake configs use `questions[]` (each with its own options) for the
active professions (OT/SLP/EDU/ABA), NOT a flat `domain.options` — render questions-first with options
as fallback (mirror EditChildDialog).
