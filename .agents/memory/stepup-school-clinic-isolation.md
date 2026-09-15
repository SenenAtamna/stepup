---
name: School/clinic workspace isolation
description: Decision for introducing school and clinic organization management without destabilizing the existing StepUp therapist app.
---

The school/clinic workspace remains a separate artifact, but platform administration is owned by the main StepUp app. The workspace must not expose a system-admin organization-creation or account-provisioning flow.

**Why:** The user explicitly assigned organization creation and school/clinic manager access to the main system-admin area; keeping a second local admin flow would create conflicting sources of truth.

**How to apply:** Put organization records and manager invitations in the main app/API. Keep the separate artifact focused on organization workspace screens and never restore a `/system-admin` route or sidebar entry there.

The intended onboarding sequence is main-app system-admin organization creation → manager invitation to the organization → organization-manager access → therapist self-registration and approval.

**Why:** The organization should control who joins while keeping therapist onboarding self-service and traceable.

**How to apply:** Keep the demo flow centered on sharing the generated link/code and approving pending join requests; do not reintroduce admin-created therapist invitations as the default experience.