---
name: Radix slider accessibility
description: The accessible slider control is the Radix thumb rather than the root wrapper.
---

Radix sliders expose the focusable `role="slider"` on each thumb. Accessible names and label targets must reach that thumb; attributes placed only on `Slider.Root` do not name the keyboard control.

**Why:** The root is a layout and interaction wrapper, while the thumb is the element that receives focus and carries the ARIA slider role. Wrapper-level labeling can appear correct in markup but remain unnamed to screen readers and role-based tests.

**How to apply:** When the shared slider wrapper accepts `id`, `aria-label`, or `aria-labelledby`, forward those attributes to the thumb that owns the slider role. Keep the existing thumb as the focusable element so keyboard behavior remains unchanged.