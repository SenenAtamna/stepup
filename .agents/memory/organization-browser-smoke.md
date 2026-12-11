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

The combined browser smoke's dashboard profession coverage changes the signed-in therapist's persisted profession; restore the intended fixture profession before testing profession-specific organization profiles.

**Why:** Organization profile saves derive profession from the authenticated profile on the server, so the dashboard stage can otherwise make a later organization profile save appear to use the wrong specialty.

**How to apply:** Reset the fixture's profession after dashboard scenarios and before loading the organization child workspace.

When route names are nested, compare parsed URL pathnames exactly instead of matching route fragments with `includes`.

**Why:** The valid `/organization/child/:id` route contains the same `/child/:id` fragment as the private route and can create false positives.

**How to apply:** Use exact pathname comparisons for private-versus-organization route assertions.

Radix Select browser checks must choose options from the currently open `role=listbox`, not the first `role=option` in the document.

**Why:** Select content can remain mounted after closing, so a generic option selector can click a stale list and leave the visible field unset.

**How to apply:** Scope option waits and clicks to `[role="listbox"][data-state="open"] [role="option"]` in CDP smoke fixtures.

After a platform administrator switches organizations and reloads, assert that the new organization's child list stays correctly scoped for a short stable interval before concluding that prior-organization children are absent.

**Why:** In a combined run, the correct organization and child can appear briefly before a subsequent render changes the list; an immediate second read can observe a transient mixed state.

**How to apply:** Keep the negative assertions for every prior organization's children, but wait for the target organization, its child, and the absence of old children to remain true before proceeding.

Long combined browser smokes can exhaust Chromium resources after repeated dashboard navigation; start documentation checks in a fresh profile after the profession-specific session suite, then restart again before organization checks.

**Why:** A full release run timed out while loading the parent-conversation patient picker after the dashboard session suite, even though the standalone smoke had passed; a fresh profile between those phases avoids carrying renderer pressure into documentation and organization checks.

**How to apply:** Give CDP requests finite timeouts, reject pending commands on socket close/error, use unique temporary user-data directories, relogin after each restart, and wait for the Chromium process group to stop before cleaning each profile.

Force-mounted tabs and dialogs can leave controls in the DOM while they are hidden or closed; use the page's visible quick action and assert the panel or dialog is visible before interacting. Enable AI response interception before opening any UI that triggers a request.

**Why:** DOM-only selectors initially interacted with hidden organization IEP content and queried session fields before their dialog opened; opening the AI panel also starts recommendation requests immediately.

**How to apply:** In authenticated browser smokes, assert a visible IEP panel after navigation, open session dialogs before checking controls, scope form selectors to the open dialog, and arm deterministic AI mocks before triggering recommendations.

The proxy-level IEP AI mock must be disabled during authorization-negative checks.

**Why:** The proxy can return a mocked success before an unauthorized request reaches the API route, making a permission test pass or fail for the wrong reason.

**How to apply:** Enable the mock only around the IEP interactions that need deterministic AI responses, then disable it before testing denied access to those endpoints.

New CDP sessions may begin on an opaque `about:blank` document, where reading `localStorage` throws; the debug endpoint can also respond before its page target is listed.

**Why:** Browser setup can fail before login if it clears storage on the initial document or treats the first successful `/json/list` response as proof that a page is ready.

**How to apply:** Launch with an explicit blank page, poll until a page target is available, and navigate to the app origin before touching browser storage.

After a browser reload, confirm `performance.timeOrigin` changed, then wait for a route-specific rendered state to remain stable before using controls; when scrolling to a CDP click target, use an instant scroll and wait for layout to settle.

**Why:** A reload command can return while the old DOM still satisfies generic selectors, or a new document can briefly show an incomplete loading state before authentication and child data finish rendering; smooth scrolling can also leave the measured click point outside the viewport.

**How to apply:** After reload, require a changed document time plus a route-specific default state such as the reset active tab, keep it true briefly before interacting, and scroll targets with `behavior: "instant"` before dispatching mouse input.

When a browser smoke's temporary API server shares the isolated test Supabase project with API integration tests, disable its startup and periodic auth-ban synchronization.

**Why:** A full-project sync can ban another test's disposable expired user and turn an expected API 403 into an authentication 401.

**How to apply:** Set `DISABLE_AUTH_BAN_SYNC=1` only for the temporary browser-smoke API process; keep auth-ban synchronization enabled for ordinary and production servers.

Private child records load one content section at a time; navigating to a child route does not make the session or profile panel active by itself.

**Why:** The section picker is the intentional default state, so tests that inspect hidden session/profile content can fail even when the route and data are correct.

**How to apply:** In browser checks, select the sessions, reports, or profile section explicitly and wait for its pressed/active state before asserting section-specific content.

Radix dropdown smoke checks must use real CDP mouse input to open the trigger, then select the intended menu item; reload waits must target test IDs that the current component actually renders.

**Why:** Programmatic `.click()` did not open a Radix menu that listens for pointer-down, and an old nonexistent child-name test ID caused a false reload timeout even though the profile was visible.

**How to apply:** Reuse a browser-click helper for dropdown triggers and menu items, and verify wait selectors against the rendered component before increasing timeouts.

When one authenticated browser saves a therapist profile, another already-open browser does not automatically refresh its organization workspace or IEP profile choices.

**Why:** The manager's mounted workspace state stayed unchanged after a separate therapist session saved a new profile, so the selector was absent or stale despite the profile being persisted.

**How to apply:** Reload the manager's child workspace, wait for the new document and stable default tab, then open the IEP chooser before asserting that the saved profile is available.

Organization IEP generation is asynchronous: browser smoke must stub job start, status, retry, and saved inactive-draft responses; verify the notification retry keeps the selected profile and approved goal IDs; and must not expect an inline editor/save path or fall through to the real AI worker.

**Why:** The product moved to background jobs and separate non-active drafts; the legacy direct-endpoint stub missed the new path, leaving the smoke waiting and risking a real provider call.

**How to apply:** Intercept the AI-job lifecycle deterministically, verify retry produces only the originally approved goals in the separate draft after reload, and keep authorization-negative checks outside the mock.

The persistent therapist shell must not query private children while an organization route is active.

**Why:** The shell stays mounted across workspace switches, so a private-child query can run again after the browser has entered the organization flow and violate its data boundary.

**How to apply:** Disable the shell's private-child query on `/organization` routes and keep the browser smoke's private-table request assertion enabled for the organization flow.