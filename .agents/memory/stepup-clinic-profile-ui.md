---
name: School/clinic profile UI
description: User preference for simplifying organization child screens using the private child profile as their visual reference.
---

Use the private child profile as the preferred visual reference when simplifying school/clinic child screens.

Organization managers need their own easy, fast, attractive organization dashboard, not the therapist's assigned-patient dashboard.

The private therapist dashboard should share the organization dashboard's visual style, while preserving separate private and organization options for therapists who use both.

**Why:** The user requested the same stronger style for private therapists and explicitly warned that therapists may have both private and organization workspaces.

**How to apply:** Keep the active workspace clearly labelled, preserve access to each applicable workspace, and never combine their clinical lists or summary counts.

**Why:** The user explicitly said the therapist-focused organization dashboard is not relevant for an administrator.

**How to apply:** Present organization-wide management information and scoped navigation for managers, while preserving the separate therapist experience and organization isolation.

Use a calm, guided questionnaire for child profiles: show one functional domain at a time, group related questions, allow skipping areas that have not been observed, and save progress when moving between domains. Keep this flow consistent for private and organization profiles without adding points, streaks, or competitive game mechanics.

**Why:** The user said the private child profile UI is better and asked for recommendations.

**How to apply:** Reuse its simple visual hierarchy and familiar navigation for clinic records, while keeping organization context, team information, and assignment-based permissions clear. For professional questionnaires, prefer a grouped guided flow over rendering every question at once or requiring one separate screen per question.

When a compact profile action menu opens a modal, keep its menu entry a plain `DropdownMenuItem` and mount the controlled dialog outside the menu content. Nested `DialogTrigger` elements can disappear from the accessible menu or lose the dialog when the menu closes.

**Why:** UI tests exposed that nested Radix menu/dialog triggers were not reliably available or opening in the compact private and organization profile menus.

**How to apply:** Set dialog state from the menu item's `onSelect`, then pass `open` and `onOpenChange` to the sibling dialog; preserve the dialog's standalone trigger for other contexts.
