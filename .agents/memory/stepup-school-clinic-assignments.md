---
name: School/clinic child assignments
description: Product rules for representing one organization child with multiple team assignments in the isolated school/clinic artifact.
---

The school/clinic child model is organization-owned, not therapist-owned: a child can have several active assignments, each therapist keeps their own role, there is no required lead, one documenting therapist per session, and either an owned or shared goal.

**Why:** A single therapistId loses care-team accountability. A lead label does not change who can write, so the assignment role is what matters: a therapist documents in their own profession, while a consultant or view-only person can open the file and cannot change it.

**How to apply:** Keep assignment collections as the source of truth. New saves use מטפלת נוספת for a documenting therapist, יועצת, or צפייה בלבד. Do not require or create a מובילה. Legacy מובילה rows still count as documenting until the assignment is saved again. When reading older browser state, convert a legacy single therapistId into one documenting assignment without inventing additional team members.