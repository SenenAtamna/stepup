---
name: StepUp secret-free production builds
description: Safe Supabase configuration for building public StepUp routes without credentials.
---

When building StepUp in a secret-free environment, provide build-scoped placeholder values for `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; use a reserved `.invalid` host and a clearly fake key. Do not use production values.

**Why:** Public-route HTML generation can evaluate a shared module path that initializes the Supabase browser client, which throws when either public configuration value is absent. The generated public pages do not need a live Supabase connection.

**How to apply:** Unset all real credentials, pass harmless placeholder public values only to the build command, and do not persist them in project configuration.
