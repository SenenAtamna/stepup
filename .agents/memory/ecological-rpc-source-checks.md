---
name: Ecological RPC source checks
description: Reliable read-only comparison of ecological RPC source and safe diagnosis of SQLSTATE 22023.
---

Compare `pg_proc.prosrc` with the function body extracted from the latest repository migration as data in the analysis script. Embedding the full SQL body into a generated SQL string literal can produce a false mismatch through an extra quoting layer. Inspect every static `RAISE EXCEPTION ... ERRCODE = '22023'` branch in both the wrapper and base function.

When the API maps 22023 to a generic error, a direct read-only RPC probe using the visible route parameters may still succeed. Treat that as evidence of a request-path discrepancy, not proof that the failing branch is known. Keep server validation unchanged; surface only allowlisted static error identifiers in the isolated QA harness, never raw values or free-form database messages.

**Why:** A test API request returned the generic 22023 response while the isolated test project's function bodies matched the repository and a direct read-only probe succeeded with the same year and period.

**How to apply:** Recheck the exact route arguments and safe server-side error identifier before changing QA fixture order/data or applying any test-only migration.
