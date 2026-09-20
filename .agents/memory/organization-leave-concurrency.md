---
name: Organization leave concurrency
description: How organization leave and assignment replacement must serialize.
---

Assignment replacement must lock every requested therapist profile before changing child assignments, then recheck approved organization membership after the lock. Organization leave locks the departing therapist profile before removing membership and assignments.

**Why:** A route-level membership read can succeed before leave commits; without the same profile lock and an in-transaction membership recheck, a queued replacement can insert an assignment after the therapist has left.

**How to apply:** Keep the lock/recheck invariant in the database RPC, use a later forward-only migration for changes to recorded schema history, and test both transaction orderings with a real concurrent integration test.