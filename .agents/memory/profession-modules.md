---
name: Profession module boundaries
description: Durable architecture rule for keeping StepUp profession data independently maintainable.
---

Keep profession-specific questionnaires, session form definitions, summaries, ecological forms, and clinical knowledge isolated by stable profession key. Shared UI, validation, and registries should stay generic and thin; they may connect modules but must not mix one profession's content into another. Kindergarten teacher is a distinct profession that can be chosen during self-signup, but self-signup grants no organization membership or manager rights and is not a clinical goal-bank source.

**Why:** The user wants to improve one profession without mixing domains or unintentionally changing another profession, and explicitly approved kindergarten-teacher self-signup.

**How to apply:** Add or revise only the affected profession's source and its isolation tests. Keep teacher on the public signup list without adding it to clinician/admin role lists; organization membership and teacher designation remain manager-controlled. Never fall back to another profession's clinical goals.

Teacher subtypes should be recorded as optional answers inside the existing profession-specific questionnaire, not as a new database identity or role. Dynamic contribution goal choices come only from finalized ecological plans; if none exist, keep the contribution saveable. Tachi may explicitly import authorized, saved team contributions as evidence without auto-copying them into the plan.

**Why:** This preserves older contribution records and avoids a schema migration while keeping plan evidence attributable and approval-controlled.

**How to apply:** Add subtype or evidence-import behavior to the relevant questionnaire and Tachi evidence picker; validate dynamic goal IDs against finalized plans on the server and keep imports user-selected.
