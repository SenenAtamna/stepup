---
name: StepUp sharing concurrency
description: Security rules for invitation tokens, revocation, and ownership changes under concurrent requests.
---

Invitation creation, token rotation, owner cancellation, revocation, acceptance, and ownership transfer must use database transactions with one lock order: lock the child first, then invitation rows. Revalidate identity, entitlement, ownership, target membership, and invitation status after the child lock. Ownership columns must be immutable through direct client updates and change only inside the guarded transfer transaction.

Authenticated clients must have read-only access to collaborator membership rows. Membership creation, revocation, and ownership-related membership changes must happen only inside the guarded `SECURITY DEFINER` RPCs; an owner UUID alone is never authority to add a collaborator directly.

**Why:** Route-level or pre-lock authorization followed by privileged writes creates check/use races. Without the child-first recheck, concurrent transfers can both succeed, a former owner can revoke access, an old invitation can be accepted after ownership moves, or cancellation can falsely report success after acceptance wins. Direct membership writes also bypass invited-email confirmation, token expiry, and recipient acceptance entirely.

**How to apply:** Any future sharing action that creates, rotates, cancels, accepts, revokes, restores access, or changes ownership must share the database lock order, reject stale ownership/status inside the RPC, block direct membership DML and ownership-column PATCHes, and include concurrent plus direct-bypass regression tests. Keep sharing schema/RPC changes in one uniquely versioned migration, or in strictly increasing unique versions; same-prefix patch migrations can replay in the wrong order.

PostgREST-facing RPC wrappers must declare explicit parameter names that match the JSON keys sent by Supabase clients.

**Why:** PostgreSQL accepts unnamed positional parameters, but PostgREST cannot resolve a named `.rpc()` payload against them; the function exists yet the API call fails at runtime.

**How to apply:** Name every input in RPCs called through Supabase/PostgREST, and include one live named-argument call in migration verification—not only direct SQL invocation.