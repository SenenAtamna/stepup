---
name: Workspace script working directories
description: Working-directory behavior for shared scripts invoked from package commands.
---

When a shared workspace script is launched by a package-level command, its process working directory is the package directory, not necessarily the monorepo root. Resolve workspace-relative paths from the script's own URL instead of relying on `process.cwd()`.

**Why:** Running the Google Ads browser smoke from StepUp's package command initially resolved the Vite executable relative to the app directory twice.

**How to apply:** For scripts in root-level `scripts/`, derive the repository root from `import.meta.url` whenever the script may be invoked through a filtered package command.
