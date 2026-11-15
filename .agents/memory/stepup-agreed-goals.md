---
name: Agreed goals across child plans
description: Rules for showing approved plan goals in child files, session records, observations, and exports.
---

Use current approved plans as the source of agreed goals: the active private IEP, submitted individual organization plans, and finalized ecological plans. Organization goals must remain scoped to the active organization, current year, active child assignments, and active team sources.

**Why:** clinicians need one consistent set of agreed goals without changing the existing plan approval flow or exposing another organization's records.

**How to apply:** show goals read-only in the child summary, offer them as one-tap choices in sessions and observations, and render a Hebrew summary table in DOCX exports. Preserve goal IDs for linkage and show readable labels to people. Do not change the canonical goal bank.

Session and observation goal links can be kept with the existing record payload when it safely supports them; avoid a database migration just to add these links.

**Why:** this feature connects existing records to approved plans and does not require a new clinical data source.

**How to apply:** keep the approval source authoritative, avoid silent edits to plans, and retain tenant/assignment checks when loading or exporting the linked goals.
