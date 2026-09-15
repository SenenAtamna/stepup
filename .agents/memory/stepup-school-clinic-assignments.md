---
name: School/clinic child assignments
description: Product rules for representing one organization child with multiple team assignments in the isolated school/clinic artifact.
---

The school/clinic child model is organization-owned, not therapist-owned: a child can have several active assignments, exactly one primary assignment, role/status dates per assignment, one documenting therapist per session, and either an owned or shared goal.

**Why:** A single therapistId loses care-team accountability and makes shared clinical work ambiguous; the UI must preserve who is primary, who documented a session, and who owns or shares each goal.

**How to apply:** Keep assignment collections as the source of truth for new UI work. When reading older browser state, convert a legacy single therapistId into a primary assignment without inventing additional team members. Before moving beyond the demo artifact, persist these relationships server-side with organization-scoped permissions.