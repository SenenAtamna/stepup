---
name: monorepo typecheck build ordering
description: Why per-artifact typecheck can fail with TS6305 in a fresh checkout, and the openai lib's pre-existing build blocker.
---

# Monorepo typecheck build ordering

Per-artifact typecheck (`pnpm --filter @workspace/<artifact> run typecheck`,
i.e. `tsc -p tsconfig.json --noEmit`) relies on TypeScript **project
references**. In a fresh checkout the referenced libs under `lib/*` are not
built, so you get `TS6305: Output file '.../dist/index.d.ts' has not been
built from source file ...`. Build the referenced libs first
(`tsc --build`, or the root `pnpm run typecheck` which runs `typecheck:libs`
before per-artifact checks).

**Why:** base tsconfig sets `noEmitOnError: true` and uses composite project
references, so imports of a referenced project resolve to its emitted `.d.ts`,
not its source — the lib must build cleanly for dependents to typecheck.

**How to apply:** when a single artifact's typecheck fails only with TS6305,
the artifact code may be fine; build its `lib/*` references first, then
re-run. `noUnusedLocals` is false repo-wide, so dead imports don't error.

**Known blocker (may be fixed later):** the openai integration lib
`lib/integrations-openai-ai-server/src/image/client.ts` has had pre-existing
TS18048 errors (`response.data` possibly undefined) that block `tsc --build`
of that lib, cascading into TS6305 for every artifact that imports it
(e.g. api-server). Fix is safe optional chaining like `response.data?.[0]`.

**Known pre-existing noise in `@workspace/stepup` typecheck (ignore — not your
change):** `tsc -p` reports recharts-vs-react-19 JSX type errors in
`components/SessionProgressChart.tsx` and `components/ui/chart.tsx`
(TS2607/TS2786/TS2339 on `Tooltip`/`Legend`/`Line` and chart tooltip props),
plus `components/ui/input-otp.tsx` TS18046 (`inputOTPContext` is unknown).
These predate current work; a clean stepup typecheck means *no errors outside
these three files*.
