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

Meta tracking is enabled by default only on public marketing and signup routes until the visitor chooses “רק הכרחיות”; never track authenticated or clinical routes. Public PageView and successful-signup CompleteRegistration use paired Pixel/CAPI events with one event ID. CAPI may include the fixed public URL, validated client IP, browser user-agent, and `_fbp`/`_fbc`; never send identity, organization, form, or clinical fields. Keep automatic advanced matching disabled, and do not add another server sender without checking for an external Gateway or legacy source.

**Why:** StepUp handles sensitive clinical data. Public-route opt-out applies only to marketing measurement; clinical data and routes remain excluded. A second independent sender could duplicate conversions.

**How to apply:** Load Pixel/CAPI on eligible public routes unless essential-only is stored, clear local measurement identifiers on opt-out, share the same generated ID between browser `eventID` and server `event_id`, and inspect external Meta sources before adding any additional sender.

For Meta deduplication, verify the active Conversions API Gateway's website origin and domain alias before routing the Pixel through it or adding another server sender. An active Gateway or a Business Manager dataset connection alone does not prove the Pixel is sending through the Gateway endpoint.

**Why:** Meta's Gateway can generate and propagate matching event IDs only when browser events use its configured endpoint; a second independent server sender can create unmatched or duplicate events.

**How to apply:** Before adding a sender beyond the app's paired Pixel/CAPI events, inspect the Gateway's own setup/admin configuration for its endpoint and allowed website domain. Do not infer that endpoint from the separate Business Manager CAPI dataset-connection page.

In Meta Events Manager, the Event Deduplication table's overlap rate is distinct from key presence: 100% per source means that source includes the key, while overlap measures the events with that key received across both Pixel and CAPI. Event coverage (CAPI volume compared with unique browser events) is a separate metric.

**Why:** The adjacent percentages can be mistaken for proof that browser and server event IDs match, leading to unnecessary or harmful tracking changes.

**How to apply:** Compare recent sampled browser and server event IDs for exact equality. Interpret the overlap with its shown rolling window in mind, and check for legacy sources if current sample IDs differ.
