---
name: Session context isolation
description: The "continue where we left off" reminder belongs to the current therapist's own sessions.
---

When selecting the prior-session reminder for a child record, use only sessions authored by the currently signed-in therapist, including in organizations with several active professionals.

**Why:** The reminder is meant to continue the current user's own work, not another professional's latest session.

**How to apply:** Filter session records by the authenticated therapist before choosing the newest goal and status; keep this separate from organization-wide agreed-goal status summaries.

For AI-generated adaptive-session preparation, do not pass the complete prior-step database row as an outcome object. Send only validated outcome/support enums, and include a therapist note only after removing the child's name and known identifiers.

**Why:** The prior-step row also contains free-text notes and internal IDs; including it wholesale can expose personal or clinical details to the model.

**How to apply:** Project the row into an explicit safe shape before prompt construction, sanitize optional notes, and keep prompt/content logs suppressed.
