---
name: Clinical engine source workflow
description: Durable source and regeneration rule for the profession-specific clinical decision-engine library.
---

The profession-specific clinical decision engine is sourced from the attached architecture JSON and consumed through the generated TypeScript library module. Generated knowledge is not a hand-edited source.

**Why:** Keeping one structured source prevents profession/domain drift and makes validation of the six profession keys, activity age ranges, triggers, adaptations, scaffolding, and decision rules repeatable.

**How to apply:** Change the source architecture data, run the library generator, and run its drift/structure check before changing prompt or preparation behavior.