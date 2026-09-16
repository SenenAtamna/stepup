---
name: Therapist organization context
description: Organization membership, manager approval, and patient-level private versus organization context.
---

Therapists have one optional approved organization membership while private work remains represented by `NULL` on the patient assignment. Organization membership is established only after a manager approves a therapist request using an organization join code.

**Why:** The same therapist may work in both a school/clinic and privately, so a therapist-level organization alone cannot prevent records from being mixed.

**How to apply:** Treat organization membership and patient context as separate concerns. Enforce patient organization assignment in the server/database, and keep platform administrators (`is_admin`) separate from organization managers (`organization_role`).

Platform administrators may inspect any organization without being members of one. The organization workspace therefore resolves an active organization from an explicit selection, a valid profile organization when present, or the first available organization, and carries that context on subsequent requests.

**Why:** Requiring `profiles.organization_id` for `is_admin` made the organization workspace inaccessible to system administrators, whose role is intentionally platform-wide.

**How to apply:** Keep the selected organization scoped to the workspace request/header; never turn it into a membership or patient assignment. Non-admin users must continue to use only their approved organization.