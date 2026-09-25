---
name: School/clinic server persistence
description: Durable architecture choices for moving the isolated school/clinic artifact from demo state to authenticated server storage.
---

The school/clinic artifact must keep its shell, overview, and join-request list derived from the authenticated workspace response; seeded UI data is not acceptable in the manager view.

**Why:** The artifact had real server-backed children/team data but still rendered a seeded manager name, date, tasks, and join request, which made unrelated information appear to belong to the signed-in organization.

**How to apply:** Include the current profile identity and organization-scoped pending join requests in the workspace response, and route approve/reject actions through the manager endpoint before refreshing the workspace.

The displayed team invite URL uses the fixed public origin `https://STEPUPAPP.CO` while the public join flow is not otherwise being changed.

**Why:** Preview and development origins are not suitable for links an organization manager shares with staff.

**How to apply:** Keep the organization-specific join code and `/join/<code>` path, but do not derive the displayed invite URL from `window.location.origin`.
The school/clinic artifact must call the shared API at `/api`, not append its own `/stepup-school-clinic/` base path. Its data belongs in organization-scoped Supabase tables with RLS and audit triggers; the API derives organization and author identity from the authenticated profile.

**Why:** The artifact has a non-root preview path, while the API is a separate artifact mounted at `/api`; using the web base path produces a proxy 502. Browser storage cannot provide cross-device or cross-user persistence or authorization.

**How to apply:** Keep mutations server-mediated, validate the caller's organization before every child-scoped operation, and refresh the workspace after successful writes and auth changes. Never reintroduce localStorage as the source of truth.

The workspace response must include `join_code` in both the active organization and the available-organization list; the UI may select the active organization from the latter.

**Why:** A response can contain the correct code on the active organization while the UI still renders a blank value if its organization switcher list omitted that column.

**How to apply:** Select and forward `join_code` for every organization option, generate one when a legacy organization has none, and merge the active organization into the client model defensively.

System administrators must choose an organization explicitly before opening the School/Clinic workspace; a legacy `profiles.organization_id` is not an automatic connection.

**Why:** An administrator can manage multiple organizations without working in any of them, so silently opening a trial or stale organization is misleading and can expose the wrong workspace context.

**How to apply:** Return an organization-selection response when an admin has not chosen an organization, render a chooser, and clear the in-memory selection after sign-out.

Child-level clinical records must not rely on organization membership alone for direct authenticated database access. Use server-mediated reads and writes that also verify child assignment, or add equivalent child-aware RLS before granting direct table access. Any `SECURITY DEFINER` RPC that bypasses those checks must be executable only by the service role.

**Why:** A member can belong to an organization without being assigned to every child in it. The membership-only helper is too broad for child clinical data, and an unrestricted privileged RPC can bypass the API's assignment checks.

**How to apply:** Keep new child-record tables inaccessible to `anon` and `authenticated` unless child-aware RLS is present; derive actor and organization from the authenticated request, verify an active assignment or manager role in the API, and grant privileged RPC execution only to the service role.

Organization-child functional profiles belong to each therapist separately; the server derives the profile owner and profession from the authenticated user. IEP drafting must use a saved profile explicitly selected from the child's team and recheck that its owner still has an active assignment. Never supplement it from private-patient records.

**Why:** Therapists contribute distinct observations and recommendations, so combining their profiles or silently substituting private records would blur clinical ownership and organization boundaries.

**How to apply:** Keep each profile keyed by child and therapist, expose only profiles for active child assignments, and validate the selected profile and current assignment again when generating an IEP.

A professional profile is eligible as the IEP basis only when it has functional detail (at least one selected questionnaire answer or domain note) and context (background, strengths, or adaptations). Diagnosis alone is not enough; partial profiles remain saveable drafts.

**Why:** A diagnosis-only or context-only entry does not support a useful individualized functional plan, while blocking draft saves would prevent therapists from completing the profile over time.

**How to apply:** Enforce the completion rule on the server, explain it in the editor, and allow incomplete profiles to save while keeping them unavailable for IEP generation.