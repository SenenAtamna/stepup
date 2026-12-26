---
name: Ecological RPC source checks
description: Reliable read-only comparison of ecological RPC source and safe diagnosis of SQLSTATE 22023.
---

Compare `pg_proc.prosrc` with the function body extracted from the latest repository migration as data in the analysis script. Embedding the full SQL body into a generated SQL string literal can produce a false mismatch through an extra quoting layer. Inspect every static `RAISE EXCEPTION ... ERRCODE = '22023'` branch in both the wrapper and base function.

When the API maps 22023 to a generic error, a direct read-only RPC probe using the visible route parameters may still succeed. Treat that as evidence of a request-path discrepancy, not proof that the failing branch is known. Keep server validation unchanged; surface only allowlisted static error identifiers in the isolated QA harness, never raw values or free-form database messages.

**Why:** A test API request returned the generic 22023 response while the isolated test project's function bodies matched the repository and a direct read-only probe succeeded with the same year and period.

**How to apply:** Recheck the exact route arguments and safe server-side error identifier before changing QA fixture order/data or applying any test-only migration.

For organization HTTP QA, model IEP `content.goals` as records containing a `description` (not strings); the workspace GET parses each goal before the ecological RPC runs. After saving configuration and a contribution, reload the workspace and use its current `configVersion` and saved contribution ID for draft/plan requests.

**Why:** The isolated RPC succeeded while HTTP GET failed because a QA IEP fixture supplied string goals; once corrected, later ecological writes also required freshly loaded source IDs and configuration version.

**How to apply:** Keep synthetic organization fixtures in the same dependency order and shape as the live UI contract; do not “fix” these failures by weakening route validation.
