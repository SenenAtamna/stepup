---
name: StepUp Vitest runtime
description: Full frontend test runs can hit per-test timeouts under suite load even when targeted tests pass.
---

The full StepUp browser-heavy test suite may need a longer Vitest per-test timeout than the default five seconds; raising the command-level timeout avoids changing unrelated tests.

**Why:** Several UI flows exceeded five seconds only during the full suite, while all 540 frontend tests passed with a 15-second command-level timeout.

**How to apply:** Run focused tests first, then use `vitest run --testTimeout=15000` for full frontend-suite verification when normal load causes intermittent UI-test timeouts.
