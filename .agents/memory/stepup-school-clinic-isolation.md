---
name: School/clinic workspace isolation
description: Decision for introducing school and clinic organization management without destabilizing the existing StepUp therapist app.
---

The school/clinic management experience is intentionally developed as a separate artifact first, with browser-persisted demo state and no changes to the existing StepUp routes, schema, API, or RLS.

**Why:** The current StepUp app is a working therapist workflow with owner-oriented access control. Introducing organization-wide roster, roles, and assignments directly into it would create a high-risk cross-cutting change before the organization model is agreed and tested.

**How to apply:** Keep new organization-management work in the isolated school/clinic artifact until the user explicitly approves a reviewed data/API integration. When integrating, preserve the existing artifact and add server-side organization access control before replacing local demo state.

The intended onboarding sequence is system-admin organization creation → generated organization ID and connection code/link → therapist self-registration → organization-manager approval. Manual creation of therapist accounts is not the primary flow.

**Why:** The organization should control who joins while keeping therapist onboarding self-service and traceable.

**How to apply:** Keep the demo flow centered on sharing the generated link/code and approving pending join requests; do not reintroduce admin-created therapist invitations as the default experience.