---
name: Organization Storage upload limits
description: Empirically verified upload MIME restrictions for school/clinic organization documents.
---

The live `school-clinic-documents` bucket rejects `application/octet-stream` and accepts Word document uploads with `application/vnd.openxmlformats-officedocument.wordprocessingml.document`.

**Why:** Storage enforces an allowed-MIME list that is not apparent from the cleanup code, so generic integration-test payloads can fail before exercising cleanup.

**How to apply:** Use the DOCX MIME type for generated Word documents and disposable storage fixtures, and test against the configured bucket rather than assuming arbitrary MIME types are accepted.
