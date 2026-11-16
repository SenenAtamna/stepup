---
name: Profile questionnaire cards and notes
description: User's UX requirement for question numbering and free-text notes in therapist profile questionnaires.
---

In therapist profile questionnaires, keep each question number visually inside its question card and provide an optional writing field for each question. Keep the existing domain-level note field too.

Keep the questionnaire focused on one domain at a time, show answered-question counts and incomplete domains in the review, and hide blank optional notes until a therapist chooses to add or edit them. Save profile answers to the server after a short debounce and keep the saved indicator truthful; do not use browser storage for clinical content.

**Why:** The user asked for question numbers to stay inside the block and for a place to write observations alongside the selectable answers.

**How to apply:** Preserve question-specific notes separately from domain notes in both private and organization profiles, so edits and reloads do not overwrite either kind of note. Keep the completion summary honest about unanswered questions, and make the same flow work in private and organization profiles.
