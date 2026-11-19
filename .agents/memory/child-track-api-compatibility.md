---
name: Child track API compatibility
description: Preserve existing organization-child clients as active-track routing evolves.
---

Child create/update API requests must continue to accept payloads that predate the `activeTrack` fields. On create, derive a default from the educational setting when available, otherwise use the shared-plan default. On update, omission means preserve the stored track and manual-selection flag.

**Why:** Older web clients and saved integrations can remain in use during a rollout; requiring the newly introduced fields caused otherwise valid child operations to fail.

**How to apply:** When extending child-routing request schemas, keep new routing fields optional at the API boundary, normalize them server-side, and test both legacy payloads and explicit track changes.
