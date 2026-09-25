---
name: Authenticated organization browser smoke
description: Environment-specific constraints for real StepUp browser checks.
---

Headless Chromium CDP checks must coerce DOM selector expressions to booleans because returning a DOM node with `returnByValue` evaluates as undefined. A local front proxy also needs explicit persistent-connection and process-group teardown; Vite HMR WebSocket failures are expected when that proxy only forwards HTTP.

**Why:** The first live runs rendered the correct page and passed the intended flow, but false selector waits, HMR noise, and lingering child processes made the check look broken or time out.

**How to apply:** Keep browser smoke assertions boolean-valued, preserve real runtime errors while filtering only known local HMR noise, and always terminate the proxy plus spawned service groups in `finally`.

Supabase disposable-user passwords must stay below the provider's 72-character maximum; bound generated run-tag and role-label portions rather than using them untrimmed.

**Why:** Longer role labels in a unique browser-smoke run tag can make fixture creation fail before the actual browser regression starts.

**How to apply:** When adding disposable accounts to an authenticated smoke, keep the email unique but cap the password components before calling the Supabase admin user API.

Organization-switching smoke tests must verify both the selection request payload and the organization-scoped child workspace query, not only the rendered child cards.

**Why:** A stale client state can show the correct-looking route or cards while the server request still targets the previous organization.

**How to apply:** After each administrator selection, assert the organization-context body, child list, opened-child route, and workspace query all identify the same organization; assert prior children are absent.

Dashboard private-patient smoke fixtures should create the patient through the real authenticated quick action, then delete the returned `children` row during cleanup.

**Why:** Service-role-seeded private rows did not reliably exercise the authenticated list path, while the real create flow covers the shortcut and confirms the persisted patient is visible to the therapist.

**How to apply:** Complete profile fields before opening the dashboard, wait for the patient option after each picker loads, and keep the dynamically returned child id in fixture cleanup.

Radix Select browser checks must choose options from the currently open `role=listbox`, not the first `role=option` in the document.

**Why:** Select content can remain mounted after closing, so a generic option selector can click a stale list and leave the visible field unset.

**How to apply:** Scope option waits and clicks to `[role="listbox"][data-state="open"] [role="option"]` in CDP smoke fixtures.

The combined organization smoke can fail later, after the dashboard checks pass, when the platform administrator's second-organization reload still renders a child from the first organization; an isolated dashboard-only run is useful for validating dashboard changes.

**Why:** The failure is in the existing organization-switch/reload section and is reproducible independently of dashboard documentation behavior, so it should not obscure a passing dashboard smoke.

**How to apply:** When validating dashboard quick actions, run the dashboard section in isolation if the full smoke reaches this unrelated stale-child assertion; do not attribute that failure to dashboard save handling without a dashboard-stage failure.

The browser smoke can remain pending after Chromium exits because CDP commands have no timeout or socket-close rejection.

**Why:** On 2026-09-25, Chromium disappeared while the smoke runner and local services remained alive; the release gate eventually reported only `spawnSync pnpm ETIMEDOUT`, not the underlying browser state.

**How to apply:** Give CDP requests finite timeouts and reject pending commands on WebSocket close/error before increasing the outer release-gate timeout; verify disposable fixtures are cleaned after aborts.