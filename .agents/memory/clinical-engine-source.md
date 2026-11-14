---
name: Clinical engine source workflow
description: Durable source and regeneration rule for the profession-specific clinical decision-engine library.
---

Each clinical profession has its own JSON knowledge source; the emotional-therapy adolescent track remains separate. The attached architecture file is retained as an archive, while generated TypeScript is output only.

**Why:** The user wants professions independently maintainable without mixing domains. The generator must still validate profession identity, activity age ranges, triggers, adaptations, scaffolding, and decision rules.

**How to apply:** Change only the relevant profession JSON, run the library generator, and run its drift/structure check before changing prompt or preparation behavior.

The emotional-therapy engine has a separate adolescent knowledge track for ages 13–18; ages 4–12 continue using the original track.

**Why:** Adolescent activities and language should not be mixed into the child track or selected only by filtering child activities.

**How to apply:** Keep the adolescent JSON as a distinct validated source and resolve it by age when selecting emotional-therapy clinical knowledge.

Clinical-engine goals copied into `goal_bank` must use only the approved source activity goal text, explicit numeric age bounds parsed from its age group, and the canonical StepUp profession label.

**Why:** Goal recommendations must remain clinically sourced, profession-scoped, and age-appropriate; AI-generated or loosely inferred goal-bank content is not approved.

**How to apply:** Add or correct goal-bank rows through a forward-only, idempotent Supabase migration, then verify each sourced row and its inclusive age eligibility.

The goal bank is a curated subset of clinical-engine activities, not an automatic copy of every activity. Keep approved domain scope explicit in regression checks, and map source profession labels to canonical goal-bank labels explicitly; related source files can use different labels for the same profession.

**Why:** Automatically treating every source activity as approved would silently expand clinical scope, while comparing source labels directly with bank labels would reject valid canonical mappings.

**How to apply:** When changing the approved set, make the clinical scope decision explicit, then check exact goal text, profession mapping, and parsed age bounds against the migration seed and any later correction migrations.

The user approved expanding sourced goals to ages 3–6 for the early-childhood organization plan, and explicitly approved the special-education scope for kindergarten teachers. Use only approved source text, with kindergarten-specific goals and objectives kept in their own profession source.

**Why:** Three-year-olds need supported ecological goals, but clinical wording must not be invented or borrowed across professional roles without explicit approval.

**How to apply:** Keep age-3–6 JSON separate per profession, verify goals against approved sources, preserve the approved kindergarten objectives and setting limits, and do not extend this cross-role approval to other professions.