---
name: School/clinic workspace isolation
description: Decision for introducing school and clinic organization management without destabilizing the existing StepUp therapist app.
---

The school/clinic management experience is intentionally developed as a separate artifact first, with browser-persisted demo state and no changes to the existing StepUp routes, schema, API, or RLS.

**Why:** The current StepUp app is a working therapist workflow with owner-oriented access control. Introducing organization-wide roster, roles, and assignments directly into it would create a high-risk cross-cutting change before the organization model is agreed and tested.

**How to apply:** Keep new organization-management work in the isolated school/clinic artifact until the user explicitly approves a reviewed data/API integration. When integrating, preserve the existing artifact and add server-side organization access control before replacing local demo state.