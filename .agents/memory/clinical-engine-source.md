---
name: Clinical engine source workflow
description: Durable source and regeneration rule for the profession-specific clinical decision-engine library.
---

The profession-specific clinical decision engine is sourced from the attached architecture JSON and consumed through the generated TypeScript library module. Generated knowledge is not a hand-edited source.

**Why:** Keeping one structured source prevents profession/domain drift and makes validation of the six profession keys, activity age ranges, triggers, adaptations, scaffolding, and decision rules repeatable.

**How to apply:** Change the source architecture data, run the library generator, and run its drift/structure check before changing prompt or preparation behavior.

The emotional-therapy engine has a separate adolescent knowledge track for ages 13–18; ages 4–12 continue using the original track.

**Why:** Adolescent activities and language should not be mixed into the child track or selected only by filtering child activities.

**How to apply:** Keep the adolescent JSON as a distinct validated source and resolve it by age when selecting emotional-therapy clinical knowledge.

Clinical-engine goals copied into `goal_bank` must use only the approved source activity goal text, explicit numeric age bounds parsed from its age group, and the canonical StepUp profession label.

**Why:** Goal recommendations must remain clinically sourced, profession-scoped, and age-appropriate; AI-generated or loosely inferred goal-bank content is not approved.

**How to apply:** Add or correct goal-bank rows through a forward-only, idempotent Supabase migration, then verify each sourced row and its inclusive age eligibility.

The goal bank is a curated subset of clinical-engine activities, not an automatic copy of every activity. Keep approved domain scope explicit in regression checks, and map source profession labels to canonical goal-bank labels explicitly; related source files can use different labels for the same profession.

**Why:** Automatically treating every source activity as approved would silently expand clinical scope, while comparing source labels directly with bank labels would reject valid canonical mappings.

**How to apply:** When changing the approved set, make the clinical scope decision explicit, then check exact goal text, profession mapping, and parsed age bounds against the migration seed and any later correction migrations.