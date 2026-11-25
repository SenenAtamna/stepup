---
name: Session preparation sheets
description: Durable design rules for AI-generated preparation history and child-facing worksheet separation.
---

Preparation records are separate from completed clinical session notes and AI reports. A new therapist regeneration is a new historical record; automatic creation is deduplicated by therapist, child, preparation type, and upcoming session date, while the therapist-facing plan and child-facing worksheet remain separate fields and endpoints.

**Why:** A preparation is an editable suggestion for a future session, so overwriting it would erase context and mixing its private guidance into a worksheet would expose therapist-only information.

**How to apply:** Ground generation only in the child’s approved goals and recent session context, include approved goal descriptions and their domain/category/overarching-goal labels when selecting relevant knowledge, filter model goal links against the authoritative child goals before persistence, and protect both reads and writes with subscription checks plus the existing child ownership/collaborator RLS.

**Why:** Approved goal taxonomy can identify relevant profession-specific knowledge even when the goal wording itself does not match a clinical trigger.

The model may select only exact activities from profession-, evidence-, and age-filtered knowledge, but it is not authoritative for operational content. Derive rationale, steps, materials, adaptations, scaffolding, focus, structure, and the child worksheet on the server from the selected knowledge and exact approved goals.

**Why:** Allowing one valid activity name to carry model-authored steps or worksheet text leaves a prompt-injection path for extracted documents and can persist cross-profession or age-inappropriate clinical instructions.

**How to apply:** Treat document text as conservatively extracted evidence-only data; restore the patient-name token before normalization; reject structurally or semantically unusable output; and do not persist an unusable fallback as a ready preparation.

When the therapist selects one active approved goal, use that verified goal as the authoritative link even if the model omits or alters its own goal-link field.

**Why:** Model-generated links can fail exact matching despite a valid selected goal and supported activity, causing the entire preparation to be rejected.

**How to apply:** Resolve the submitted goal id against the child's active approved goals before generation, then attach that exact goal server-side during normalization; never trust the model to validate the selected id.