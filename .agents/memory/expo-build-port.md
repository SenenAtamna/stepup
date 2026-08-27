---
name: Expo build Metro port
description: The static Expo build must support a configurable Metro port in shared Replit workspaces.
---

Rule: keep the Expo static-build script's Metro health checks, bundle URLs, manifest URLs, and spawned process on one configurable port, defaulting to 8081.

**Why:** shared workspaces can have mockup or other dev servers occupying 8081; a hardcoded build port makes an otherwise healthy Expo build fail in non-interactive mode.

**How to apply:** set `METRO_PORT` to a free port for manual or concurrent builds; do not change the app's runtime networking or hardcode a replacement port.