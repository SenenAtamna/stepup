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

Meta tracking must be opt-in and limited to public marketing routes. PageView may be sent through both browser Pixel and CAPI with the same event ID after consent; the server may include only browser user-agent and `_fbp`/`_fbc` identifiers. Keep automatic advanced matching disabled, and keep the existing completed-signup sender unchanged unless its source is separately verified.

**Why:** StepUp handles sensitive clinical data. CAPI requires a `user_data` object and deduplication depends on the matching event name and ID, but sharing names, contact details, IP addresses, or clinical fields is unnecessary for PageView deduplication.

**How to apply:** Load Pixel/CAPI only after explicit consent and only on public routes, share the same generated ID between browser `eventID` and server `event_id`, and never send form, identity, organization, IP, or clinical fields.

For Meta deduplication, verify the active Conversions API Gateway's website origin and domain alias before routing the Pixel through it or adding another server sender. An active Gateway or a Business Manager dataset connection alone does not prove the Pixel is sending through the Gateway endpoint. Only add a direct PageView sender after confirming no Gateway endpoint is configured and Meta confirms PageView is browser-only; leave an existing server-side registration sender untouched.

**Why:** Meta's Gateway can generate and propagate matching event IDs only when browser events use its configured endpoint; a second direct server sender can create unmatched or duplicate events. Restricting a replacement to the known-missing PageView avoids duplicating the existing registration stream.

**How to apply:** Inspect the Gateway's own setup/admin configuration for its endpoint and allowed website domain. Do not infer that endpoint from the separate Business Manager CAPI dataset-connection page.

In Meta Events Manager, the Event Deduplication table's overlap rate is distinct from key presence: 100% per source means that source includes the key, while overlap measures the events with that key received across both Pixel and CAPI. Event coverage (CAPI volume compared with unique browser events) is a separate metric.

**Why:** The adjacent percentages can be mistaken for proof that browser and server event IDs match, leading to unnecessary or harmful tracking changes.

**How to apply:** Compare recent sampled browser and server event IDs for exact equality. Interpret the overlap with its shown rolling window in mind, and check for legacy sources if current sample IDs differ.
