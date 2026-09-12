---
name: Responsive pricing cards
description: Layout rules for StepUp's public pricing comparison cards.
---

Plan comparison cards must remain direct siblings of the responsive grid, and the grid should use start alignment when the cards have different content heights.

**Why:** A nested second card silently collapses the comparison into one column, while default grid stretching makes the shorter plan look unnecessarily tall.

**How to apply:** When changing the public pricing section, verify the JSX nesting and inspect both a narrow embedded preview and a desktop-width layout.