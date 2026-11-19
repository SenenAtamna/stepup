---
name: RTL comparison keyboard scrolling
description: Keyboard behavior for focusable, horizontally scrolling RTL comparison tables.
---

Do not assume `tabIndex=0` makes an RTL overflow region respond to arrow keys. Handle horizontal arrow-key scrolling explicitly and verify the region's scroll position changes in a real browser at a narrow viewport.

**Why:** Chromium browser testing showed that a focusable RTL comparison region did not move when arrow keys were dispatched, even though it overflowed horizontally.

**How to apply:** For RTL comparison tables, test the actual horizontal movement after focusing the scroll region; a DOM-only accessibility assertion is not enough.
