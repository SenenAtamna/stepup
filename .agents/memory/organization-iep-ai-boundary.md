---
name: Organization-scoped IEP AI drafts
description: Privacy boundary and job-lifecycle constraints for AI drafting on organization child records.
---

Organization IEP drafts may use only clinical fields from the selected organization and child, plus goals explicitly selected from that child's organization goal list. Never read private-patient clinical tables or reuse private-patient routes. Return AI output to the editor; save only through the organization IEP flow after user review.

The draft job is process-memory state scoped to the user, organization, and child. This avoids reusing a private async job store tied to private children and avoids a database migration. An API restart can discard an active job or its result, so the UI must let the user retry.

**Why:** Organization and private clinical records are separate security domains. No new database schema was authorized for this feature, so a retryable ephemeral job is safer than binding organization work to a private-child record.

**How to apply:** Any future durable job store needs organization-scoped ownership, fresh access checks when polling, and retention cleanup. Do not use private `children`, `sessions`, or AI-report records as an organization data source.