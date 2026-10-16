---
name: StepUp Vitest JSX runtime
description: JSX runtime behavior in StepUp's isolated Vitest tests.
---

StepUp's Vitest environment can execute JSX components through the classic JSX runtime even when the production Vite build uses automatic JSX handling; JSX-bearing components should explicitly import React.

**Why:** Production typecheck/build passed while a test-only render failed at runtime with `React is not defined`.

**How to apply:** When adding a JSX component or TSX test, include the React import unless the Vitest transform is deliberately changed and verified.
