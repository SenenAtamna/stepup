---
name: Hebrew clinical document output
description: Project rule for language and technical metadata in exported clinical documents.
---

Clinical exports such as TALA/IEP documents should display Hebrew-only, human-readable labels and content. Keep raw IDs, file paths, internal source tags, and implementation metadata out of the exported pages while preserving provenance internally.

For individual TALA Word documents, preserve the user's supplied section order and headings: תוכנית לימודים אישית (תל״א), שנת לימודים, פרטי המטופל, רקע ותקציר, חוזקות/הצלחות/משאבים תומכים, תפקוד נוכחי לפי תחומים, מטרות שנתיות, המלצות מקצועיות, והמלצות להורים/בית. The annual-goals table uses columns for number, goal, domain, indicators, strategies, and timeline. Do not replace this layout with a raw listing of JSON schema fields.

The ecological shared TALA remains a separate document structure organized by kindergarten environment, with shared goals and contributions grouped by profession. The individual template does not replace the ecological format.

**Why:** the user explicitly asked for Hebrew terms only, pointed out confusing source metadata, and supplied the desired individual TALA structure.

**How to apply:** inspect visible text before presenting a clinical export, use Hebrew labels, keep required records internal, and apply the supplied section order only to individual TALA exports.
