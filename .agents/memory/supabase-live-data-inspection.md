---
name: Supabase live-data inspection
description: Constraints when checking live Supabase records from the agent environment.
---

Live Supabase data must not be inferred from model billing alone. The configured MCP or connector may fail independently of the application, so a document list is only authoritative after a successful read against the correct project.

**Why:** AI billing identifies model usage, not the user, document, or route that caused it; StepUp also has live integration tests that generate temporary AI reports and clean them up.

**How to apply:** If live reads fail, report the limitation and use code/test evidence only as a likelihood, not proof of persisted user documents. Never expose or store credentials while trying alternate read paths.