---
name: One-off calendar meeting session links
description: Rules for linking one-off calendar meetings to private or organization session notes.
---

One-off calendar meetings and saved session notes are separate records. Link them only with the explicit meeting ID supplied through the save flow; never infer a link from matching child and date. Meeting title, time, duration, and note edits do not update the clinical note. While a note is linked, the event's child identity and meeting mode must remain stable so the note cannot appear under another child's event. Deleting either record leaves the other record intact; deleting the meeting clears only the link.

**Why:** A date-based or child reassignment can make a clinical note appear to belong to the wrong meeting, and deleting calendar metadata must not delete clinical documentation.

**How to apply:** Keep the foreign-key relationship explicit, validate event ownership and child identity at save time, and preserve the linked note when calendar events are edited or deleted.
