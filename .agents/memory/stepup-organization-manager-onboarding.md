---
name: Organization manager onboarding
description: The distinction between organization-manager accounts and therapist professional-profile onboarding
---

Organization-manager accounts must not be forced through the therapist-only professional profile form or shown the therapist dashboard. Their role is `manager`, while their stored profession marker is not one of the clinical profession labels accepted by the profile-update endpoint. They should see a minimal organization-management landing screen and use the organization workspace.

**Why:** The manager-creation flow intentionally creates a non-clinical account with `organization_role=manager`; treating it as a therapist causes the blank profession field, a rejected profile update, and irrelevant free-plan/patient/treatment controls.

**How to apply:** Any future onboarding gate, dashboard navigation, subscription card, or profile-completion check must exempt organization managers while continuing to require professional details and treatment controls for therapist accounts. Manager summaries should use organization-scoped server counts and the organization's join code, not therapist-private data.