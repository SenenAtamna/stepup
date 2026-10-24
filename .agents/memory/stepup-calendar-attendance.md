---
name: Therapist calendar attendance
description: Durable constraints for dated attendance and session documentation in the StepUp therapist calendar.
---

Recurring treatment definitions remain in `children.schedule`; dated attendance and links to clinical notes are stored separately. A schedule array position is not a stable occurrence identity, and rendering future schedule items must never create empty clinical sessions.

Never create or verify calendar test notes in production. Use an isolated Supabase test project or local fixtures, and remove disposable clinical fixtures after the test.

**Why:** The user requires schedule edits to preserve historical occurrence meaning while keeping attendance independent from clinical notes, and prohibits test clinical data in production.

**How to apply:** Preserve a stable ID on each recurring slot, write attendance only for a specific date, link notes explicitly, and fail closed when no isolated test environment is configured.
