---
name: Profession module boundaries
description: Durable architecture rule for keeping StepUp profession data independently maintainable.
---

Keep profession-specific questionnaires, session form definitions, summaries, ecological forms, and clinical knowledge isolated by stable profession key. Shared UI, validation, and registries should stay generic and thin; they may connect modules but must not mix one profession's content into another. Kindergarten teacher is a distinct profession that can be chosen during self-signup, but self-signup grants no organization membership or manager rights and is not a clinical goal-bank source.

**Why:** The user wants to improve one profession without mixing domains or unintentionally changing another profession, and explicitly approved kindergarten-teacher self-signup.

**How to apply:** Add or revise only the affected profession's source and its isolation tests. Keep teacher on the public signup list without adding it to clinician/admin role lists; organization membership and teacher designation remain manager-controlled. Never fall back to another profession's clinical goals.
