---
name: StepUp campaign analytics privacy
description: Privacy boundaries for campaign attribution and signup analytics in StepUp.
---

For StepUp marketing analytics, retain only sanitized campaign labels such as source, medium, campaign, and creative content. Never send signup form values, and omit free-text search terms because they can expose clinical intent.

**Why:** Campaign parameters are URL-controlled, and keyword terms can reveal sensitive clinical interests even when a user does not submit form data.

**How to apply:** When adding acquisition or signup analytics, attach only the approved campaign dimensions and fixed event metadata; do not add names, contact details, passwords, clinical inputs, or search keywords.

Meta Pixel must be opt-in and limited to public marketing routes. It may record PageView and a data-free completed-signup event only after consent; revoke consent when the user leaves those routes, and keep all patient, organization, and admin screens excluded.

**Why:** StepUp handles sensitive clinical data, while third-party ad tracking can expose browser identifiers and page context even when no form fields are attached.

**How to apply:** Load the Pixel only after explicit consent, offer an accessible way to change that choice, and never install it globally in HTML or send form, identity, organization, or clinical fields.
