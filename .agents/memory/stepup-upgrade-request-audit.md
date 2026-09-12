---
name: StepUp upgrade request audit
description: Multi-patient upgrade request decisions must be recorded atomically with actor and status transition data.
---

Admin decisions on multi-patient upgrade requests are audit events, not just mutable queue metadata. The status transition and its history row must be committed together under a row lock, with the expected prior status rechecked inside the transaction. History should snapshot the acting admin’s display name and contain only request-decision fields.

**Why:** A read-then-update route can let two admins both act on the same pending request, or leave a status change without an audit row if the second write fails.

**How to apply:** Keep approve, reject, and resolve mutations behind the service-role-only guarded RPC, and expose history through the admin API without joining clinical tables or returning clinical fields.