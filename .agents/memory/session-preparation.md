---
name: Session preparation sheets
description: Durable design rules for AI-generated preparation history and child-facing worksheet separation.
---

Preparation records are separate from completed clinical session notes and AI reports. A new therapist regeneration is a new historical record; automatic creation is deduplicated by therapist, child, preparation type, and upcoming session date, while the therapist-facing plan and child-facing worksheet remain separate fields and endpoints.

**Why:** A preparation is an editable suggestion for a future session, so overwriting it would erase context and mixing its private guidance into a worksheet would expose therapist-only information.

**How to apply:** Ground generation only in the child’s approved goals and recent session context, filter model goal links against the authoritative child goals before persistence, and protect both reads and writes with subscription checks plus the existing child ownership/collaborator RLS.