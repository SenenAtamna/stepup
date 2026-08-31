---
name: Responsive route smoke tests
description: Durable conventions for authenticated viewport regression tests in the StepUp web artifact.
---

Responsive route coverage should use local therapist/admin fixtures and mocked data hooks rather than live Supabase accounts or production records.

**Why:** Route-level checks need to be deterministic and safe to run in every workspace; coupling them to RLS, subscription state, or clinical data makes layout regressions hard to reproduce and risks touching real data.

**How to apply:** Exercise the actual page components at representative phone and desktop widths, check document overflow and essential controls, and use native DOM properties/attributes unless a jest-dom matcher setup is explicitly added to the Vitest config.

Overlay-specific coverage should mount the real dialog and layout components; trigger-only mocks can verify route actions but cannot catch clipped form content, close controls, or side-menu navigation.

**Why:** A route can expose a usable trigger while the portaled overlay itself still overflows or hides its primary action on a narrow viewport.

**How to apply:** Keep unrelated network-heavy children mocked, but open each target dialog/sheet in the fixture and assert its own dimensions, scroll contract, and required controls.

For label accessibility checks in jsdom, assert the native `HTMLLabelElement.control` relationship and resolved accessible name instead of relying on `document.activeElement` after synthetic label clicks.

**Why:** jsdom does not consistently reproduce browser focus activation for Radix labels, which can create false failures even when the rendered `for` association is correct.

**How to apply:** Verify each label's `for` value, `label.control`, and `getByLabelText` target; reserve actual click/focus assertions for a browser runner.