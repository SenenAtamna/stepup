---
name: StepUp md document library grounding
description: How the uploaded md/ official-document library feeds AI prompts in the api-server
---

The repo-root `md/` library (official Israeli special-ed templates, Hebrew) is embedded into the api-server as generated TS string modules — **not** read from disk at runtime (esbuild bundles to dist/index.mjs, so fs reads of md/ would break deploys).

**How to add a document (e.g. future OT report):** drop the .md under `md/<role>/`, add a MANIFEST entry in `artifacts/api-server/scripts/generate-library.mjs`, re-run it, and map the export in `src/routes/smart-content/library/index.ts` (report templates keyed by `normalizeProfession()` output).

**Why:** prompts must ship inside the bundle; the generator strips the "> **Original Source File:**" conversion boilerplate and escapes template literals.

**17.08 improvement rules:** the feedback doc (מטרה vs יעד, שפה מקדמת/hamburger, no X-מתוך-Y metrics, single timeframe, inviting recommendation phrasing, parent-mediated actions, Hebrew-only) is BOTH appended to `IEP_LIBRARY_GROUNDING` and hard-coded as numbered rules in `buildIEPPrompt`'s pedagogicalRules + example goals — if these rules change, update both places, or the few-shot examples will contradict the rules and the model follows the examples.

**How to apply:** IEP grounding = principles + goal-drafting rules + formats A/B (`IEP_LIBRARY_GROUNDING`); goals bank is phrasing-inspiration only (approvedGoals guarantee untouched); library report templates supersede the old `PROFESSION_TEMPLATES` summaries per profession, with fallback for professions lacking a library doc. The old `guidelines.ts` still holds superseded duplicates (class-teacher IEP template, old summaries) kept only as fallback.

**Test note:** the ai-smoke suite makes real OpenAI calls and takes ~10 min — run it via the `ai-smoke` workflow (shell exec 5-min cap kills it; nohup children get reaped between shell calls).
