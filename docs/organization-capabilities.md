# Organization capabilities

## Inventory and authorization

The main StepUp administrator organization list owns platform configuration.
The main organization child profile and school/clinic workspace use the same
`school-clinic/workspace` API. Approved memberships choose the explicit organization;
child assignments further restrict therapists, while managers retain oversight.
Private children and their workflows are unrelated and unchanged.

All existing workspace, team, child, assignment, profile, goal, session, note,
observation, IEP, report, parent conversation, download and delivery operations
remain baseline. There are **no production optional capabilities** at present.
The registry is intentionally empty; testing injects a representative extra only
into fixtures. Do not relabel baseline functionality as optional.

## Registering a real extra

1. Add a stable key and Hebrew label to `optionalCapabilities` in
   `lib/stepup-catalog/src/organization-capabilities.ts`. Omitted `defaultEnabled`
   means false. A true default requires explicit product approval.
2. Add a **new** forward-only Supabase migration inserting the same key/default
   into `organization_capability_registry`. Never update a recorded migration.
   The server verifies parity and denies extras on missing configuration.
   Apply migrations using the existing isolated-test-schema and release process.
3. Keep membership, role, assignment and subscription checks on every operation.
   After those checks resolve the organization, call
   `await requireOrganizationCapability(auth.admin, auth.organizationId, key)`.
   Never take an unverified organization ID from the request as proof of access.
   Map `CapabilityError.status`, `.message` and `.code` to the HTTP response.
   Unknown keys return 403; unverifiable configuration returns 503.
4. Guard **all** related reads, writes, exports and direct downloads. The flag is
   not a tenant authorization mechanism. A new table also needs tenant RLS and
   storage access rules; otherwise direct Supabase access can bypass an API guard.
   For background work, bind organization AND actor when queued and recheck
   membership/assignment/subscription/capability before executing or releasing
   results. Recheck at token redemption, signing, retry and delivery. Do not
   queue unrestricted work or return long-lived public download URLs.
5. Use `OrganizationCapabilityBoundary` from the shared catalog around the
   extra's route/panel, supplying the current organization, workspace
   `capabilities` and registered `capability` key. Use `capabilityAvailable`
   for navigation visibility. Keep baseline boundaries without a capability.
   The boundary unmounts child state on tenant changes and shows a clear
   unavailable message without deleting data.
6. Extras must refresh policy on mount/focus and periodically while open, fail
   closed on failed refresh, and clear their organization-scoped query caches on
   switch/sign-out or capability denial. Never persist clinical UI in a global
   cache. Current baseline screens have no optional data to revoke; no extra
   polling is added until an extra exists. Server guards always read fresh state.
7. Extend fixture tests for both organizations, multi-membership, disabled and
   failed configuration, direct API access and existing role restrictions.

## Persistence and audit

Only an authenticated system administrator can call the SQL setter. Direct
table writes by authenticated users are revoked. The API also verifies platform
administrator status and rejects unregistered keys. A transaction locks the
organization, validates boolean overrides, writes them and records actual
effective old/new values, actor and timestamp. No-op saves do not create events.
All organizations inherit defaults without inserting per-organization rows.
Explicit overrides pin the chosen state. Disabling never removes feature data.
Audit rows survive organization deletion and are readable only by system admins.

The admin panel loads afresh on opening, handles save failures, and distinguishes
baseline from optional capabilities. It intentionally has no invented switches.
