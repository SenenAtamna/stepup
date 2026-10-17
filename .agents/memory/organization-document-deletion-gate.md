---
name: Organization document deletion gate
description: How clinic report and delivery work must coordinate with organization storage cleanup.
---

Clinic report generation, delivery retries, and asynchronous delivery processing must claim organization document work before they start. Organization deletion can close the gate only when the active claim count is zero, and it must do so before collecting storage paths. If cleanup or the database delete fails, reopen the gate so an administrator can retry.

**Why:** Storage is outside the database transaction. Without coordinating in-flight uploads and delivery work with cleanup, a newly created document can be left orphaned after its organization is deleted.

**How to apply:** Preserve the database claim/gate ordering whenever adding report or delivery work. Do not collect storage paths before deletion has closed the gate; clear the gate on every failed deletion path.
