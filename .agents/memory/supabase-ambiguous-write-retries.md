---
name: Supabase ambiguous write retries
description: Safe retry behavior when a Supabase/PostgREST write may have reached the database but its response was lost.
---

When a Supabase insert fails with a transient network error, the database may already have committed the row even though the caller received no response. Retrying must reuse the same stable row ID, then check for that row after a duplicate-key result before deciding the write failed.

**Why:** a lost response makes write completion ambiguous; generating a new ID for a retry can create duplicate clinical documents.

**How to apply:** use this pattern for retryable inserts, keep the idempotency key stable when the outcome is genuinely ambiguous, and never treat a duplicate-key error as proof the first insert failed. Distinguish lost/network responses from definitive rejections such as permission errors; only warn or block changed details while the earlier write is uncertain.

Calendar event forms also need to retain their insert ID across a page reload. Persist only the random ID, indexed by a SHA-256 fingerprint of the exact request; do not store event titles, notes, or other clinical text in browser storage. Remove the key after the write is confirmed, and stop before writing if persistent storage is unavailable.

**Why:** an in-memory ID protects retries only while the dialog remains mounted, while storing the raw request to recover the ID would unnecessarily expose user-entered content.

**How to apply:** use this browser-storage pattern for calendar event insert retries that must survive reloads; keep event edits and other mutation flows separate.
