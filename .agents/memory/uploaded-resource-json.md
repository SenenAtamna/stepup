---
name: Uploaded resource JSON
description: How to locate and assess user-provided structured resource files.
---

Check the content of prior attachments, not only their extension or the latest message. Structured JSON can be saved as a `.txt` attachment. Parse it and compare it with active source files before concluding that the user did not supply the resource.

**Why:** A kindergarten-teacher goal set was supplied in a text attachment containing valid JSON, but an earlier search checked active source files and database rows without finding the attachment.

**How to apply:** Before asking the user to resend a resource, search `attached_assets` by content and inspect likely files. Then distinguish clearly between a supplied attachment and a resource that has actually been added to the app's authoritative source and wired into the runtime.
