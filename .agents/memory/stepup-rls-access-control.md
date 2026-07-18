---
name: StepUp RLS access-control (empirical)
description: Which Supabase RLS protections are proven by tests and the one known gap (billing_history INSERT).
---

StepUp's RLS policies live ONLY in the live Supabase project — there are NO
SQL/migration files in the repo, so the access-control boundary can only be
verified empirically (sign in as a non-admin therapist and probe). An automated
probe lives at `artifacts/api-server/test/rls-access-control.integration.test.ts`
(uses the service-role key for seed/verify/cleanup only, never to exercise the op).

Empirically PROVEN blocked for a normal (non-admin) therapist:
- self-promotion to admin (is_admin stays false — trigger-protected)
- editing / deleting another therapist's profile + subscription fields
- reading another therapist's children and sessions
- minting a signed file URL for another therapist's document via
  POST /api/child-file-url (RLS-scoped child_files SELECT → 404; owner passes)

KNOWN GAP (not yet fixed): a non-admin CAN insert `billing_history` rows
attributed to ANOTHER therapist (forged billing/audit records). The test encodes
this as `it.fails(...)` so the suite stays green but re-alerts when fixed.

**Why:** privileged admin ops run client-side (AdminUsers delete,
EditUserSubscriptionDialog update + billing_history insert), so RLS — not server
code — is the real enforcement boundary for those paths.
**How to apply:** fix is a Supabase INSERT policy on billing_history
(WITH CHECK therapist_id = auth.uid(), or admin-only). When added, flip the
`it.fails` back to a normal `it`.

**Storage gap (empirical, July 2026):** the `child-documents` storage bucket has
NO storage.objects policies for authenticated users — user-token uploads AND
signed-URL creation fail with RLS violations, and the bucket had never held a
single object (the in-app ChildFiles upload UI has therefore never worked live).
`child_files` TABLE policies are fine (user insert/select work). Server-side
docx storage therefore uses a "storage-only privileged island": verify report+
child access via the forwarded user token first, then upload/sign with a lazy
service-role client that never touches PostgREST (see smart-content/iep-docx.ts).
Fixing the in-app upload UI requires adding storage policies in live Supabase.
