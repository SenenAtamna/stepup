---
name: StepUp Radix test teardown
description: Keep Radix dialog focus-scope callbacks from leaking between jsdom test contexts.
---

Use `afterEach` to unmount React trees in tests that open Radix dialogs, then allow deferred FocusScope callbacks to finish before the test environment is torn down.

**Why:** A delayed focus callback can run after Vitest switches jsdom globals, causing `dispatchEvent` to reject an `Event` from the wrong DOM realm. The error appears as an unhandled exception in a different test file than the dialog that scheduled it.

**How to apply:** In StepUp Vitest files that exercise Radix dialogs or portals, run cleanup after every test and flush zero-delay timers before the jsdom environment changes.
