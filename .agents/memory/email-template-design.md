---
name: StepUp email template design
description: Reusable visual and content rules for StepUp user invitation emails.
---

Use the StepUp invitation email as the default style for future user-facing messages: RTL HTML email with a navy header, teal accent, white card layout, clear Hebrew hierarchy, one primary call-to-action button linking to the published app, and a plain-text fallback.

**Why:** The design gives therapists a clear, professional invitation to use StepUp while remaining readable across common email clients and accessible when HTML is unavailable.

**How to apply:** Keep the message generic and free of clinical or child information. Prefer short sections for documentation, goals/IEP, and private/organization workflows. Send both `html` and `text` payloads through the email provider; do not rely on HTML alone.

For HTML email layout, use presentation tables with inline styles rather than relying on div-based max-width. Include a conditional fixed-width table for Outlook, explicitly mark Hebrew content with `lang="he"` and `dir="rtl"`, and use table cells with background colors and padding for prominent buttons. Give the hosted logo meaningful StepUp alt text and keep a visible text wordmark beside it.

**Why:** Gmail, Outlook, and Apple Mail do not apply CSS identically; remote images can also be blocked. Table-based layout, explicit direction, and a text identity fallback reduce those differences.

**How to apply:** Use the shared email shell and brand header for new account, invitation, document, and sharing messages. Keep client-compatibility tests focused on the generated HTML across all message families.