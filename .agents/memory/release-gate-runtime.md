---
name: Release gate runtime
description: Release verification must isolate Expo Metro from the component preview server and inspect each artifact's real build output.
---

The release gate isolates Expo's Metro port because the component preview workflow commonly occupies Expo's default port; the component preview build also emits `dist/index.html` rather than the `dist/public` layout used by Vite app artifacts.

**Why:** A first gate run falsely reported a component-preview asset failure and Expo entered an interactive port-conflict prompt, which cannot succeed in a non-interactive release check.

**How to apply:** Keep clean-shell builds aware of each artifact's actual output directory. Mobile bundle builds default to an isolated Metro port and still accept an explicit `METRO_PORT` for parallel CI runs.

For a root recursive build, run artifact builds with workspace concurrency set to one. Expo Metro watches sibling artifact output directories in the monorepo, so a concurrent Vite `emptyOutDir` can remove a path Metro is indexing and fail the mobile build with `ENOENT`.

**Why:** The mobile bundle passed on its own but failed during parallel workspace builds while another artifact recreated its `dist/public` tree.

**How to apply:** Use `pnpm -r --workspace-concurrency=1 --if-present run build` for the root build; keep Metro's separate configurable port as well.

The authenticated organization browser smoke can exceed the release gate's five-minute subprocess timeout. The wrapper may report `spawnSync pnpm ETIMEDOUT` while the detached smoke process continues running.

**Why:** The smoke starts API, Vite, and Chromium processes and runs a long authenticated workflow; timing out the wrapper does not guarantee the detached browser test or its fixture cleanup stopped.

**How to apply:** After this timeout, check for orphaned smoke/browser processes before rerunning. Prefer running the smoke directly with a suitable timeout or correcting the wrapper timeout; verify disposable fixture cleanup.