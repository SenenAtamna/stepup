---
name: Organization deletion audit triggers
description: Live Supabase hard-deletion behavior for school and clinic organizations with row-level audit triggers.
---

Hard-deleting an organization can fail when cascading deletes fire `school_clinic_write_audit()` after the parent row is no longer visible: the trigger tries to write a `school_clinic_audit_log` row whose organization foreign key now fails. Reset `profiles.organization_id` and `organization_role` first, preserving another approved organization membership when one exists. Delete audited organization/clinical rows while the organization row still exists, clear its generated clinic audit rows, then delete the organization in the same transaction. Keep auth users unless the requested scope explicitly includes account deletion. Check for object-storage files separately; database cascades do not remove stored objects.

**Why:** This live-schema trigger/FK interaction caused a direct organization deletion to roll back atomically; the behavior is not represented by the repository's SQL migration files.

**How to apply:** Before changing the admin force-delete flow or cleaning test organizations, inspect live FK/trigger behavior, preserve user accounts and unrelated memberships, and verify all dependent records and storage objects after deletion.
