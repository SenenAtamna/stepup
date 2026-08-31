---
name: Responsive route smoke tests
description: Durable conventions for authenticated viewport regression tests in the StepUp web artifact.
---

Responsive route coverage should use local therapist/admin fixtures and mocked data hooks rather than live Supabase accounts or production records.

**Why:** Route-level checks need to be deterministic and safe to run in every workspace; coupling them to RLS, subscription state, or clinical data makes layout regressions hard to reproduce and risks touching real data.

**How to apply:** Exercise the actual page components at representative phone and desktop widths, check document overflow and essential controls, and use native DOM properties/attributes unless a jest-dom matcher setup is explicitly added to the Vitest config.