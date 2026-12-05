---
name: iOS PWA print handoff
description: Confirmed iPhone share-sheet behavior for print files
---

On a real iPhone using the StepUp PWA, sharing an HTML print file did not offer Print/AirPrint. The print handoff was subsequently switched to PDF.

For Word documents, avoid relying on direct Blob/anchor downloads in the iOS PWA: they can open an unsupported or blank document view. Present the file in-app and pass a `File` to the native share sheet where available; keep direct download on desktop.

**Why:** This is an operating-system share-sheet limitation that browser tests cannot verify.

**How to apply:** Keep iOS PWA print actions on the PDF handoff; do not revert to shared HTML expecting AirPrint. Route iOS Word exports through preview/share, and verify native sharing on a physical device. Verify the ready-session and standalone-worksheet paths when changing print flows.
