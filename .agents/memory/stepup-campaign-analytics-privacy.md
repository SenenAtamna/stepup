---
name: StepUp campaign analytics privacy
description: Privacy boundaries for campaign attribution and signup analytics in StepUp.
---

For StepUp marketing analytics, retain only sanitized campaign labels such as source, medium, campaign, and creative content. Never send signup form values, and omit free-text search terms because they can expose clinical intent.

**Why:** Campaign parameters are URL-controlled, and keyword terms can reveal sensitive clinical interests even when a user does not submit form data.

**How to apply:** When adding acquisition or signup analytics, attach only the approved campaign dimensions and fixed event metadata; do not add names, contact details, passwords, clinical inputs, or search keywords.
