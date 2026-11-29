---
name: iOS PWA print handoff
description: Confirmed iPhone share-sheet behavior for print files
---

On a real iPhone using the StepUp PWA, sharing an HTML print file did not offer Print/AirPrint. The print handoff was subsequently switched to PDF.

**Why:** This is an operating-system share-sheet limitation that browser tests cannot verify.

**How to apply:** Keep iOS PWA print actions on the PDF handoff; do not revert to shared HTML expecting AirPrint. Verify the ready-session and standalone-worksheet paths when changing this flow.
