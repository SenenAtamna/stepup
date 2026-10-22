---
name: StepUp campaign goals and analytics privacy
description: Acquisition objectives and privacy boundaries for StepUp campaign attribution and signup analytics.
---

Choose acquisition campaigns around a defined customer outcome, not traffic alone. For StepUp, decide whether the target is a verified therapist signup or a paid/active therapist before selecting Meta optimization and judging results. Traffic campaigns optimize for visits; that history is not equivalent to completed-signup conversion data.

**Why:** The user wants more customers, not more visitors.

**How to apply:** Start each paid campaign by naming the target customer action and success metric. Treat landing-page visits as an intermediate funnel measure, not the customer outcome.

For StepUp marketing analytics, retain only sanitized campaign labels such as source, medium, campaign, and creative content. Never send signup form values, and omit free-text search terms because they can expose clinical intent.

**Why:** Campaign parameters are URL-controlled, and keyword terms can reveal sensitive clinical interests even when a user does not submit form data.

**How to apply:** When adding acquisition or signup analytics, attach only the approved campaign dimensions and fixed event metadata; do not add names, contact details, passwords, clinical inputs, or search keywords.

Keep StepUp's own signup totals separate from Meta-attributed conversions. The in-app total represents successful account signups regardless of whether the person consented to ad tracking; it may include accounts still waiting for email verification.

**Why:** The user chose the app's actual signup count as the business metric after Meta's attributed result count differed from observed registrations.

**How to apply:** Label app-side signup totals distinctly from Meta results, and never make the app's internal count depend on Meta Pixel consent.

Meta Pixel must be opt-in and limited to public marketing routes. It may record PageView and a data-free completed-signup event only after consent; revoke consent when the user leaves those routes, and keep all patient, organization, and admin screens excluded.

**Why:** StepUp handles sensitive clinical data, while third-party ad tracking can expose browser identifiers and page context even when no form fields are attached.

**How to apply:** Load the Pixel only after explicit consent, offer an accessible way to change that choice, and never install it globally in HTML or send form, identity, organization, or clinical fields.

For Meta deduplication, verify the active Conversions API Gateway's website origin and domain alias before routing the Pixel through it or adding another server sender. An active Gateway or a Business Manager dataset connection alone does not prove the Pixel is sending through the Gateway endpoint.

**Why:** Meta's Gateway can generate and propagate matching event IDs only when browser events use its configured endpoint; a second direct server sender can create unmatched or duplicate events.

**How to apply:** Inspect the Gateway's own setup/admin configuration for its endpoint and allowed website domain. Do not infer that endpoint from the separate Business Manager CAPI dataset-connection page.
