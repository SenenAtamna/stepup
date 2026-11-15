---
name: StepUp goal-bank localization
description: How to keep therapist-facing goal-bank wording Hebrew-only without breaking server validation.
---

Goal-bank identifiers and descriptions may remain canonical in storage and request payloads, while every therapist-facing render point translates professional abbreviations and English phrases into Hebrew.

**Why:** changing stored wording can break recommendation matching and server-side allowlists; display-only translation preserves those contracts while keeping the wizard and goal-bank dialog Hebrew-only.

**How to apply:** use the shared display helpers for recommendation cards, manual bank labels, approved-goal editors, review lists, categories, and search; do not translate the value passed back to selection or generation APIs.

Only server-returned, profession/age-filtered goal-bank recommendations may auto-populate approved goals. A local catalog fallback must remain manual and must not be labeled or treated as an approved recommendation.

**Why:** local fallback data may be stale, unverified against the live bank, or unfiltered for the child’s age; auto-approval would bypass the server’s authority boundary.

**How to apply:** let the server convert LLM-selected indexes into exact bank wording and provide deterministic fallback. If the API or bank is unavailable, show a clear message and keep manual selection available without auto-approving local goals.

Canonical goal text is also checked against database seed history. Context-specific wording should be filtered or adapted only for display unless the approved canonical source is formally revised with a forward data correction.

**Why:** changing approved source text alone can conflict with the existing database rows and migration-parity tests.

**How to apply:** for age- or setting-specific wording, prefer a narrowly scoped display adaptation or recommendation filter; do not alter canonical goal-bank text as a presentation fix.

After a therapist saves a child profile, show up to three age- and profession-matched goal suggestions promptly in both private and organization flows. Suggestions remain previews until the therapist chooses them; never silently save or approve them.

**Why:** The user asked for three AI-suggested targets immediately after finishing a profile, while clinical goals still require therapist review.

**How to apply:** private suggestions may be added to the editable goals draft and persist only on explicit save. Organization suggestions remain previews and are approved in the organization IEP flow, scoped to the selected organization child and professional profile.