---
name: StepUp recurring treatment schedule
description: The web weekly treatment board uses the existing child schedule JSONB as its single source of truth.
---

Recurring treatment slots stay in the existing `children.schedule` JSONB rather than a second schedule table.

**Why:** Existing child profiles already contain therapist-defined weekly slots; reusing them prevents data loss and avoids competing sources of truth. The final children RLS policy scopes updates to accessible child records, while the owner-only workflow keeps schedule changes private to the therapist who owns the child.

**How to apply:** Keep recurring occurrences visual only—never create session rows for them. Use the shared time/range helpers for overlap checks and next-treatment calculations, and preserve legacy slots that omit `endTime` by treating them as 45-minute sessions.