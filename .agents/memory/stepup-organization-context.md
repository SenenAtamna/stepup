---
name: Therapist organization context
description: Organization membership, manager approval, and patient-level private versus organization context.
---

Therapists have one optional approved organization membership while private work remains represented by `NULL` on the patient assignment. Organization membership is established only after a manager approves a therapist request using an organization join code.

**Why:** The same therapist may work in both a school/clinic and privately, so a therapist-level organization alone cannot prevent records from being mixed.

**How to apply:** Treat organization membership and patient context as separate concerns. Enforce patient organization assignment in the server/database, and keep platform administrators (`is_admin`) separate from organization managers (`organization_role`).