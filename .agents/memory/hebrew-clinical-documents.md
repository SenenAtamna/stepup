---
name: Hebrew clinical document output
description: Project rule for language and technical metadata in exported clinical documents.
---

Clinical exports such as TALA/IEP documents should display Hebrew-only, human-readable labels and content. Keep raw IDs, file paths, internal source tags, and implementation metadata out of the exported pages while preserving provenance internally. Use the same StepUp branding, portrait page style, left-positioned tables, and common section order for private and organization TALA exports, including DOCX and PDF.

Preserve the user's supplied section order and headings: תוכנית לימודים אישית (תל״א), שנת לימודים, פרטי המטופל, רקע ותקציר, חוזקות/הצלחות/משאבים תומכים, תפקוד נוכחי לפי תחומים, מטרות שנתיות, המלצות מקצועיות, והמלצות להורים/בית. The annual-goals table uses columns for number, goal, domain, indicators, strategies, and timeline. Do not replace this layout with a raw listing of JSON schema fields.

Organization plans retain their environment and professional provenance within this common structure. Show each environment separately, keep professional contributions attributed, and preserve approved goals/objectives and linked overarching goals. Use the generic TALA title without the terms “אקולוגית” or “משותפת”; do not mix organization data with private records.

Use the application’s blue-and-white palette, omit logos from exported documents, and use only the ending line “הופק ע״י STEPUP”. Mark every synthetic case and its documents clearly as simulation data; a general TALA should not include session-observation records.

**Why:** the user explicitly asked for Hebrew terms only, pointed out confusing source metadata, supplied the desired individual TALA structure, requested the same style regardless of where a plan is created, and specified the text-only attribution and simulation marking.

**How to apply:** inspect visible text before presenting a clinical export, use Hebrew labels, keep required records internal, apply the supplied section order to every TALA export, use no logo, and place organization-specific observations beneath separate environment headings.
