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

The authenticated organization browser smoke can exceed ten minutes while running its full multi-profession flow. The `spawnSync` wrapper may report `pnpm ETIMEDOUT` while the detached smoke process continues running.

**Why:** The smoke starts API, Vite, and Chromium processes and runs a long authenticated workflow. Timing out the wrapper does not guarantee that the detached browser test or its fixture cleanup stopped; a later database-writing smoke can then overlap the orphaned run and fail misleadingly.

**How to apply:** Allow at least twenty minutes in the release gate for the full organization smoke. After any timeout, check for orphaned smoke/browser processes before rerunning; if needed, run the smoke directly with a suitable timeout or correct the wrapper timeout. Verify disposable fixture cleanup before starting another database-writing browser test.

The task-completion validation runner can stop its overall run after 30 minutes while a lock-protected release gate is still running. Its stopped status does not guarantee that nested `spawnSync` children or browser smoke processes were terminated.

**Why:** The configured checks serialize on the shared validation lock, and the API suite plus release gate can exceed the runner's polling budget. Retrying before the orphaned release gate exits can overlap test-project access or recover an interrupted browser-smoke fixture.

**How to apply:** Before retrying completion validation, inspect its `validation.json` and check for active lock holders, release-gate processes, browser smokes, and fixture journals. Do not launch another database-writing validation until those processes finish and clean up.
