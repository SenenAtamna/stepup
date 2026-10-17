---
name: Organization manager onboarding
description: The distinction between organization-manager accounts and therapist professional-profile onboarding
---

Organization-manager accounts must not be forced through the therapist-only professional profile form or shown the therapist dashboard. Their role is `manager`, while their stored profession marker is not one of the clinical profession labels accepted by the profile-update endpoint. They should see a minimal organization-management landing screen and use the organization workspace.

**Why:** The manager-creation flow intentionally creates a non-clinical account with `organization_role=manager`; treating it as a therapist causes the blank profession field, a rejected profile update, and irrelevant free-plan/patient/treatment controls.

**How to apply:** Any future onboarding gate, dashboard navigation, subscription card, or profile-completion check must exempt organization managers while continuing to require professional details and treatment controls for therapist accounts. Manager summaries should use organization-scoped server counts and the organization's join code, not therapist-private data.

For therapist accounts, profession is the only required profile-completion field. ID number, birth date, license number, and institution are optional and must not block dashboard access; they can be filled in later from profile settings.

**Why:** The user wants the therapist's profession to be required while all other personal and professional details stay optional.

**How to apply:** Keep onboarding and server validation gated on a valid profession only. Do not make other profile fields prerequisites for dashboard access.