---
name: Expo mobile preview health
description: A stale static Expo preview can fail before the Metro workflow is healthy.
---

When a mobile preview returns an HTTP failure but the Expo workflow logs show Metro waiting, restart the configured mobile workflow once and retry the preview before changing application code.

**Why:** The static artifact server can remain unhealthy across code changes even though Metro itself starts normally; restarting restored the preview without an app-code change.

**How to apply:** Treat a successful Metro start plus a failed preview health check as a workflow/runtime issue first. After restarting, inspect the browser console and screenshot before debugging UI code.