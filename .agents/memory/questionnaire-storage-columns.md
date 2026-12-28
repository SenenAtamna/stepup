---
name: Questionnaire answer columns
description: Answers are stored per question storageKey, which can differ from the domain's notes column.
---

An answer is saved in the profile column of its question's `storageKey`, while domain and question notes are saved in the domain's `notesStorageKey` column. The two often differ (fine motor under motor function). The client also adds a free-text diagnosis question that is not in the server library.

**Why:** reading only the domain column silently lost answers in completion checks and AI context.

**How to apply:** read answers per question; a column no domain uses for notes belongs to the domain that writes to it. Server evidence code must use the profile questionnaire that includes the added question.
