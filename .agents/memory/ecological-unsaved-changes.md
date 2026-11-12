---
name: Ecological unsaved changes
description: In-memory draft protection and acknowledged-save semantics for organization ecological editors.
---
Ecological edit protection stays in memory and is scoped to the authenticated user, organization, child and term. Hosts supply their own accessible confirmation UI; the shared catalog must not depend on an application's router or dialog packages.

**Why:** Clinical content must not be copied into browser storage, and the catalog serves more than one host. This feature is not durable draft recovery.

**How to apply:** Keep editor tabs mounted when hiding them, and guard destructive context changes before unmount. Use supported data-router blockers, never patch browser history. Access revocation overrides draft preservation.

Successful writes acknowledge only the submitted snapshot; later edits stay dirty. A failed history refresh after an acknowledged write is not a failed write.

**Why:** Clearing current dirty state on any successful response loses concurrent edits; retrying an already successful versioned write can produce duplicate versions or conflicts.

**How to apply:** Preserve local version advancement and baseline after write success, surface refresh failures separately, and save shared plans as drafts when navigating away—never approve automatically.
