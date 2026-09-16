---
name: Organization manager onboarding
description: The distinction between organization-manager accounts and therapist professional-profile onboarding
---

Organization-manager accounts must not be forced through the therapist-only professional profile form. Their role is `manager`, while their stored profession marker is not one of the clinical profession labels accepted by the profile-update endpoint. They should enter the dashboard and use the organization workspace.

**Why:** The manager-creation flow intentionally creates a non-clinical account with `organization_role=manager`; treating it as a therapist causes the blank profession field and a rejected profile update.

**How to apply:** Any future onboarding gate or profile-completion check must exempt organization managers while continuing to require professional details for therapist accounts.