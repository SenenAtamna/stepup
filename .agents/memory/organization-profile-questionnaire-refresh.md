---
name: Organization profile questionnaire refresh
description: How profile saves affect the organization questionnaire's in-progress domain.
---

Organization clinical-profile answers are now saved quietly without refreshing the parent workspace during autosave or domain navigation, so the editor stays on the chosen domain. The explicit profile-save action still refreshes the workspace.

**Why:** workspace reloads remounted the editor and interrupted quick domain navigation; the questionnaire already owns the latest saved content until the user explicitly finishes the profile.

**How to apply:** use the quiet save path for autosave and domain changes, and reserve parent refresh for explicit saves or route-level reloads.
