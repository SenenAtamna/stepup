---
name: Profession module boundaries
description: Durable architecture rule for keeping StepUp profession data independently maintainable.
---

Keep profession-specific questionnaires, session form definitions, summaries, ecological forms, and clinical knowledge isolated by stable profession key. Shared UI, validation, and registries should stay generic and thin; they may connect modules but must not mix one profession's content into another. Kindergarten teacher remains organization-only and is not a private therapist role or a clinical goal-bank source.

**Why:** The user wants to improve one profession without mixing domains or unintentionally changing another profession.

**How to apply:** Add or revise only the affected profession's source and its isolation tests. Change a shared registry or renderer only for genuinely shared behavior, and keep role-specific content in that role's module.
