---
name: Profession label lookups
description: Server lookups keyed by profession must accept the client labels stored in profiles; Sonner overrides need !important.
---

Profiles store the client's profession label (for example "קלינאות תקשורת", "חינוך מיוחד", "ניתוח התנהגות"), which differs from the server's normalized names ("קלינאית תקשורת", "חינוך (חינוך מיוחד)", "מנתח/ת התנהגות").

**Why:** an exact-name map silently fell back to the generic questionnaire, so every saved answer looked missing and recommendations were rejected.

**How to apply:** when adding or using a profession-keyed server lookup, normalize the stored label or match the client aliases, and test with the generated client labels.

Sonner injects runtime CSS that beats equal-specificity app rules; toast layout overrides need `!important` and a real browser render, since bounding-box checks miss the close button covering the icon.
