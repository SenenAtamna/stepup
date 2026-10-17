---
name: StepUp save announcements
description: Accessible feedback for profile-save actions and toast live-region usage
---

Use the existing Sonner toaster's polite live region for visible success and failure feedback. For a profile save, announce one concise result toast; do not repeat the same result in a second inline live region. Keep inline announcements for distinct information such as questionnaire navigation or goal-suggestion status.

**Why:** Sonner renders visible toasts inside a polite `aria-live` region, so a duplicate inline result can cause repeated speech. Save success also needs to be announced independently of follow-up goal suggestions, which can be empty or unavailable.

**How to apply:** Ensure each standalone private or organization profile save emits a toast for persistence success and failure. Test both the flow and the real toast live region.
