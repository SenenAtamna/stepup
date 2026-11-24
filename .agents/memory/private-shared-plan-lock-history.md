---
name: Private shared plan lock history
description: How to recover a private plan's prior decision after locking replaces its current status.
---

Locking a private shared plan replaces its status with `locked`, but stores the pre-lock status in the version snapshot at the plan's previous version. Use that snapshot to distinguish reviewed plans from locked drafts; reviewer identity and review details remain on the plan row.

**Why:** Reviewer attribution must survive locking without implying approval or return for drafts that were never reviewed.

**How to apply:** When reading a locked plan, match its version-history row at `plan.version - 1`; expose review attribution only for prior `approved` or `returned` statuses, and show a return note only for prior `returned` status.
