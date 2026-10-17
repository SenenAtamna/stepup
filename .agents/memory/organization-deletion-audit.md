---
name: Organization deletion audit triggers
description: Live Supabase hard-deletion behavior for school and clinic organizations with row-level audit triggers.
---

Hard-deleting an organization can fail when cascading deletes fire `school_clinic_write_audit()` after the parent row is no longer visible: the trigger tries to write a `school_clinic_audit_log` row whose organization foreign key now fails. Reset `profiles.organization_id` and `organization_role` first, preserving another approved organization membership when one exists. Delete audited organization/clinical rows while the organization row still exists, clear its generated clinic audit rows, then delete the organization in the same transaction. Keep auth users unless the requested scope explicitly includes account deletion. Supabase Storage is outside that transaction: collect organization-owned paths from records and the organization's bucket prefix, remove those objects before the database delete, and leave database rows intact if storage cleanup fails so the operation can be retried.

**Why:** This live-schema trigger/FK interaction caused a direct organization deletion to roll back atomically; the behavior is not represented by the repository's SQL migration files. Storage cannot join that database transaction, so preserving database paths on storage failure is necessary for safe retries.

**How to apply:** Before changing the admin force-delete flow or cleaning test organizations, inspect live FK/trigger behavior, preserve user accounts and unrelated memberships, remove only paths under the target organization's prefix, and verify all dependent records and storage objects after deletion.
