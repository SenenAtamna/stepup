---
name: Supabase ambiguous write retries
description: Safe retry behavior when a Supabase/PostgREST write may have reached the database but its response was lost.
---

When a Supabase insert fails with a transient network error, the database may already have committed the row even though the caller received no response. Retrying must reuse the same stable row ID, then check for that row after a duplicate-key result before deciding the write failed.

**Why:** a lost response makes write completion ambiguous; generating a new ID for a retry can create duplicate clinical documents.

**How to apply:** use this pattern for retryable document/report inserts, keep the idempotency key stable across attempts, and never treat a duplicate-key error as proof the first insert failed.
