---
name: StepUp secure document delivery
description: Security and recovery rules for emailing generated child documents.
---

Email generated documents only as generic StepUp redemption links. Never include child identity, clinical content, attachments, storage paths, raw storage URLs, or permanent signed URLs.

**Why:** Child documents are sensitive, and provider retries or process crashes must not turn one delivery into duplicate emails or reusable bearer access.

**How to apply:** Store only a token hash, require the intended authenticated therapist and current RLS/subscription access, atomically consume the token before returning a very short-lived signed URL, and fail interrupted delivery attempts into an explicit manual retry.