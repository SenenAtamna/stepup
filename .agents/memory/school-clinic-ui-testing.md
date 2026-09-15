---
name: School/clinic UI test isolation
description: Non-obvious route state that can leak between fixture-backed Wouter component tests
---

Fixture-backed school/clinic component tests must reset `window.history` before each render.

**Why:** Wouter reads the browser URL directly, and unmounting a rendered app does not restore the route. A prior test that navigates to a child detail page can make the next test start on that page instead of the overview.

**How to apply:** Before rendering `App` in each independent UI scenario, replace the jsdom URL with `/`; keep server fixture state reset in the same setup block.