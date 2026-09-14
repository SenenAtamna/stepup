---
name: OpenAI client stubbing in tests
description: How to capture smart-content prompts without making live provider calls.
---

When testing prompt construction through the API route, stub the shared OpenAI client's `models.retrieve` and `chat.completions.create` methods directly; replacing `globalThis.fetch` after the client is initialized does not intercept its requests.

**Why:** The OpenAI client can retain its transport after initialization, so a fetch wrapper may miss the request and accidentally run a slow live generation.

**How to apply:** Keep Supabase and the Express route real, replace only the provider methods for deterministic prompt assertions, and always restore both methods in a `finally` block.