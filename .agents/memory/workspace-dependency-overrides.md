---
name: Workspace dependency overrides
description: Compatibility rule for security overrides in the pnpm workspace.
---

When a workspace override patches a vulnerable transitive dependency, pin the replacement to a compatible major version rather than using an open-ended `>=` range.

**Why:** An open-ended brace-expansion override selected v5 for minimatch v3, whose caller expects the v1 API; this caused ESLint to fail at startup.

**How to apply:** Check the requesting package's semver range and runtime API before broadening a transitive override. Prefer an exact patched version in the compatible major, then reinstall and run the affected tool.
