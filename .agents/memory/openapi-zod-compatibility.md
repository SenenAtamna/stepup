---
name: OpenAPI Zod compatibility
description: Format generation can target a newer Zod API than the installed runtime.
---
Use explicit string patterns for UUID contracts while the current Orval output targets Zod's newer standalone format helpers.

**Why:** An OpenAPI UUID format generated `zod.uuid()` even though the workspace uses Zod 3, breaking the generated schema build. A string pattern preserved validation without changing runtime dependencies.

**How to apply:** After adding formatted fields, run code generation and inspect compiler errors before consuming the schemas. Revisit this workaround when generator and Zod versions are deliberately aligned.
