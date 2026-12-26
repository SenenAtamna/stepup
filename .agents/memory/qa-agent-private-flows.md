---
name: Isolated QA flow harness
description: Safety and cleanup principles for automated therapist workspace QA flows.
---

Private QA flow execution uses an explicitly injected deterministic driver rather than silently falling back to live HTTP or AI providers. Record each created child, Storage key, and dependent database row in the run journal as soon as the identifier becomes available. Include indirect records created by adaptive-session preparation and recording, not only the primary cycle row.

**Why:** private clinical workflow routes can create several linked records and stored documents; a partial failure must not leave test data behind or unexpectedly consume live AI quota.

**How to apply:** keep test drivers injectable for unit checks, require opt-in for any live execution, and ensure the existing cleanup sequence can discover every created object before deleting database or Auth records.
