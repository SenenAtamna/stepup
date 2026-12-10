---
name: StepUp RLS access-control (empirical)
description: Keep test-schema RLS checks aligned with repository security migrations while verifying production separately.
---

StepUp's RLS state is split between repository migrations and the live Supabase
project. A test-schema migration does not prove that production has received the
same change; verify production only through the authorized migration workflow.
The integration probe uses test-project credentials for seed/verify/cleanup and
a real user token for the operation under test.

Empirically PROVEN blocked for a normal (non-admin) therapist:
- self-promotion to admin (is_admin stays false — trigger-protected)
- editing / deleting another therapist's profile + subscription fields
- reading another therapist's children and sessions
- minting a signed file URL for another therapist's document via
  POST /api/child-file-url (RLS-scoped child_files SELECT → 404; owner passes)

Repository/test-schema hardening denies direct `INSERT` on `billing_history` to
authenticated users, including self-attributed rows. Legitimate admin changes
write billing history through the server's service-role client. Keep the RLS
probe asserting that direct user inserts are rejected; do not restore a client
insert policy. Production rollout status is separate and must not be inferred
from the test schema.

**Why:** a client-controlled billing-history row can forge subscription
transitions; privileged writes must stay behind server authorization.
**How to apply:** retain the no-INSERT grant for authenticated users and test
that user-token writes fail while authorized server-side admin updates still
record their audit history.

The admin deletion path is acceptance-tested with a real existing administrator
session obtained through Supabase's one-use magic-link flow. The test deletes
only a disposable therapist and verifies Auth removal, profile cascade, and
surviving audit history.

**Why:** a UI confirmation alone cannot prove the privileged server action,
database cleanup, or historical audit retention work together.

**How to apply:** keep destructive acceptance probes disposable and verify both
the deleted principal and the retained administrative history.

**Production billing-history status:** historical live-project probes found
broader SELECT, UPDATE, and DELETE access. The production migration state has
not been rechecked here; treat those permissions as unverified until the
authorized production workflow confirms the deployed policy set.

**Storage gap (empirical, July 2026):** the `child-documents` storage bucket has
NO storage.objects policies for authenticated users — user-token uploads AND
signed-URL creation fail with RLS violations, and the bucket had never held a
single object (the in-app ChildFiles upload UI has therefore never worked live).
`child_files` TABLE policies are fine (user insert/select work). Server-side
docx storage therefore uses a "storage-only privileged island": verify report+
child access via the forwarded user token first, then upload/sign with a lazy
service-role client that never touches PostgREST (see smart-content/iep-docx.ts).
Fixing the in-app upload UI requires adding storage policies in live Supabase.

Administrators have locked-session SELECT visibility across children and use the
explicit `unlock_session` RPC for cross-child unlocks. Direct session UPDATE
remains owner/collaborator-only, and the trigger rejects content changes during
any unlock while checking the child owner or DB-verified administrator.

**Why:** PostgREST evaluates mutation response visibility against the newly
unlocked row, which is intentionally hidden by the locked-only admin SELECT
policy. An explicit RPC can return only a boolean while retaining that
least-privilege visibility model.

**How to apply:** preserve the RPC's admin check and single-column update,
keep the direct UPDATE policy owner/collaborator-only, and test admin read,
admin RPC unlock, collaborator denial, content tampering, and unlocked-session
editing with real tokens.

Supabase Auth account deletion cascades through `public.sessions` using the
internal `supabase_auth_admin` database session. The locked-session trigger must
allow that internal cascade while continuing to reject client-side deletes.

**Why:** otherwise deleting a therapist with any locked clinical session fails
inside Auth with `locked sessions cannot be deleted`, even though all foreign
keys are correctly configured for cascading cleanup.

**How to apply:** keep the exception scoped to `auth.role() = 'service_role'`
or `session_user = 'supabase_auth_admin'`, and include a locked session in the
admin-deletion acceptance test.

## Read-only patient-file sharing

Patient-file sharing is a report-level share of the active תל"א, not a
`child_collaborators` grant. Legacy collaborator rows and invitations may stay
for compatibility, but recipient-facing RLS for children, sessions, reports,
files, goals, insights, and preparations must remain owner-only.

**Why:** report sharing can return exactly one authorized report through the
server, while child-scoped collaborator RLS exposes the entire clinical file
and is too easy to reuse for writes.

**How to apply:** route new patient-file invitations through
`report_share_invitations`; revalidate owner, recipient email, share status,
expiry, and subscription on every report-share read or mutation. Preserve
administrator locked-session visibility separately from collaborator access.
