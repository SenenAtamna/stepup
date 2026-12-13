---
name: Signed signup email verification
description: Preserve signup passwords by verifying email through the application instead of Supabase signup magic links.
---

Do not use Supabase `generateLink({ type: "magiclink" })` for signup verification or restore a password afterward. Issue an app-signed HMAC token with a stored one-time nonce and expiry, then confirm only the user's email through the backend. Keep password recovery on its existing `type: "recovery"` path and retain compatibility with previously sent `token_hash` signup links.

**Why:** signup magiclink generation can clear the password hash for unconfirmed users, while updating the password afterward can invalidate the one-time OTP.

**How to apply:** when changing signup verification, use the signed backend flow for new emails, keep legacy signup callbacks working, and never include password data in resend or verification-token operations.
