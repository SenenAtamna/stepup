---
name: Isolated QA flow harness
description: Safety and cleanup principles for automated therapist workspace QA flows.
---

Private and organization QA flow execution uses an explicitly injected deterministic driver rather than silently falling back to live HTTP or AI providers. Record each created child, organization, secondary Auth user/profile, class, Storage key, and dependent database row in the run journal as soon as the identifier becomes available. Include indirect records created by adaptive-session preparation and recording, not only the primary cycle row. Keep cleanup table coverage and foreign-key deletion order aligned with the rows the flow can create.

**Why:** private and organization workflows can create linked clinical records, multiple temporary identities, and stored documents; a partial failure must not leave test data behind or unexpectedly consume live AI quota.

**How to apply:** keep test drivers injectable for unit checks, require opt-in for any live execution, and ensure cleanup discovers all created objects before deleting database or Auth records.

Recommendation-gate checks cost no AI tokens when the temporary child's age is outside every goal bank: passing the gate then returns `insufficient_bank`. Treat any other success reason as a failure.

The lint explicit-any baseline counts the word in comments too ("before any call"), so reword the comment rather than raising the baseline.
