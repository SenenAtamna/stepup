---
name: Release gate runtime
description: Release verification must isolate Expo Metro from the component preview server and inspect each artifact's real build output.
---

The release gate isolates Expo's Metro port because the component preview workflow commonly occupies Expo's default port; the component preview build also emits `dist/index.html` rather than the `dist/public` layout used by Vite app artifacts.

**Why:** A first gate run falsely reported a component-preview asset failure and Expo entered an interactive port-conflict prompt, which cannot succeed in a non-interactive release check.

**How to apply:** Keep clean-shell builds aware of each artifact's actual output directory. Mobile bundle builds default to an isolated Metro port and still accept an explicit `METRO_PORT` for parallel CI runs.