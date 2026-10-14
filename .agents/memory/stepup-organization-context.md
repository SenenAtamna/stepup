---
name: Therapist organization context
description: Organization membership, manager approval, and patient-level private versus organization context.
---

Therapists may have approved memberships in multiple organizations while private work remains represented by `NULL` on the patient assignment. Organization membership is established only after a manager approves a therapist request using an organization join code.

**Why:** The same therapist may work in both a school/clinic and privately, so a therapist-level organization alone cannot prevent records from being mixed.

**How to apply:** Treat organization membership and patient context as separate concerns. Enforce patient organization assignment in the server/database. Platform administrators (`is_admin`) retain the therapist/private-patient flow, but do not bypass organization-manager checks when creating or assigning organization children.

Platform administrators may inspect any organization without being members of one. Organization-context loading must only list organizations and preserve a valid existing profile organization; it must not choose or persist the first available organization. Active context changes require an explicit user selection.

**Why:** Automatically selecting and persisting the first organization made users appear connected to an organization without their action.

**How to apply:** Keep explicit selection scoped to the workspace request/header and persist it only after the user selects it; never turn a list/load request into a membership or patient assignment. Non-admin users must continue to use only their approved organization.

Regular therapists manage organization context and review assigned patients inside the main StepUp dashboard; the separate School/Clinic artifact is reserved for organization-management workspace flows.

**Why:** Sending therapists into the management artifact exposes the wrong experience and makes the main patient workflow harder to find.

**How to apply:** Keep organization names and active-state controls out of the global Sidebar; the `/organization` page is the folder-like entry point where therapists explicitly open an organization and view assigned patients. Reserve `/stepup-school-clinic/` navigation for organization managers or administrators who need the organization workspace.

Organization-assigned children use the main StepUp organization child-detail route rather than the private `/child/:id` profile route or the manager School/Clinic artifact; links must carry the selected `organization_id`.

**Why:** Organization children live in `school_clinic_children`, while the private therapist flow reads `children` and intentionally excludes organization rows; therapists need a treatment view without entering the manager workspace.

**How to apply:** From the main organization folder, link assigned children to `/organization/child/:id?organization_id=...`; keep `/child/:id` private and `/stepup-school-clinic/` for the organization management workspace.

Organization managers must have an approved `organization_memberships` row in addition to the legacy profile pointer; legacy manager profiles may need a one-time repair when opening the workspace.

**Why:** The school/clinic workspace authorizes non-admin users from approved memberships, while older manager provisioning populated only `profiles.organization_id` and `organization_role`.

**How to apply:** Provision managers with an approved manager membership, and safely backfill that membership only when the legacy manager pointer references an existing organization.

The separate school/clinic artifact delegates authentication to the main StepUp `/auth` route and must distinguish an unauthenticated session from an authenticated account with zero organizations.

**Why:** Direct artifact visits are common, and exposing raw API errors makes a normal sign-in or first-organization setup look like a system failure.

**How to apply:** Show a sign-in entry screen for 401/no-session responses; show a separate no-organization state with a path back to StepUp for organization setup.

Organization-scoped school/clinic writes are service-role mediated, so trigger validation must verify the referenced therapist/author membership directly rather than depending on `auth.uid()`.

**Why:** The API uses a service-role client after performing its own caller authorization, and service-role trigger execution does not carry the caller's JWT identity.

**How to apply:** Keep actor membership checks in database triggers for assignments, goals, sessions, and notes, but validate the row's referenced user against approved memberships; reserve `auth.uid()` checks for client-facing RLS policies.

Organization deletion must clear legacy `profiles.organization_id` references before deleting the organization row; the deletion flow must never call Supabase Auth user deletion.

**Why:** The live database enforces `profiles_organization_id_fkey`, so deleting first fails, while organization cleanup must not remove reusable user accounts.

**How to apply:** For administrator force deletion, reset affected profile organization pointers first, then delete the organization and its organization-owned rows/memberships; keep auth users intact.

When a regular therapist leaves an organization, remove their membership and active child assignments, but preserve the user account, private patients, and historical organization records.

**Why:** Leaving is an access change, not a data-deletion request; retaining private and historical records avoids accidental loss while revoking current organization access.

**How to apply:** Require an explicit confirmation, reject the action for manager memberships, clear the active profile pointer only when it targets the left organization, and fall back to another approved membership when available.

Platform administrators who also have an approved therapist membership may leave that therapist membership; the administrator privilege alone must not hide the leave action.

**Why:** Some StepUp accounts combine platform administration with hands-on therapy work, and those users still need to disconnect their own therapist access without deleting the account.

**How to apply:** Authorize organization leave from the membership row, not only from `profiles.is_admin`; keep manager memberships protected until management transfer exists.

Legacy `profiles.organization_id` pointers are not equivalent to approved organization membership for the therapist organization list or leave action.

**Why:** Platform administrators can have stale legacy pointers while the atomic leave RPC correctly requires a real approved membership, which otherwise produces a confusing failed leave.

**How to apply:** Build “my organizations” from approved membership rows; treat stale-pointer leave attempts as an already-removed access state and refresh the list instead of presenting a generic server error.

Organization child detail requests must return an explicit authorization denial when a therapist requests a child outside their active assignments, rather than a successful empty workspace.

**Why:** A successful empty response makes a direct deep link indistinguishable from a missing record and weakens the browser-level proof that profile, session, and care-team data are protected.

**How to apply:** Keep list responses filtered to active assignments, and make a requested inaccessible child fail closed with a non-disclosing 403 that the UI renders as an authorization message.

Saved organization IEP provenance should retain only a snapshot of the selected profile ID, therapist identity/name, and profession; never copy the profile's clinical content into the IEP attribution.

**Why:** Teams need to identify the clinical perspective behind a plan later, while the profile's detailed content remains governed by child-level access checks.

**How to apply:** Resolve provenance from the organization profile and its active child assignment on the server, and expose it only with authorized child IEPs.

Co-assignment does not grant therapists access to one another's authored session notes, team notes, or parent-conversation records; managers and system admins retain organization oversight. Generated clinical drafts must use the same author filters as the interactive workspace.

**Why:** Sharing a child and an IEP does not imply that every clinician may read another clinician's authored notes.

**How to apply:** Enforce authorship filtering server-side for note reads and AI/report sources, with manager/admin oversight as an explicit exception.