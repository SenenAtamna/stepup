---
name: Signup magiclink password restoration
description: Preserve a newly chosen password when public signup generates a Supabase magiclink.
---

After public signup creates an Auth user with an explicit password, generating the signup `magiclink` can leave `auth.users.encrypted_password` NULL. Restore the password with `auth.admin.updateUserById` immediately after successful link generation and before email delivery. Only pass the password in the newly-created signup flow; resend flows do not have the user's password and must not overwrite existing credentials. If restoration fails, fail signup and remove its just-created request and account, logging only safe error codes.

**Why:** a production account was confirmed by OTP but password login returned `invalid_credentials`; read-only inspection found a NULL password hash, while the client submitted nonempty credentials correctly.

**How to apply:** when changing public signup or verification-email generation, preserve this ordering and keep the restore context out of resend/admin reminder paths. Add an order test that verifies generateLink → updateUserById → email dispatch.
