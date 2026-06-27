---
name: monorepo @types/react version pin
description: Why the whole monorepo must stay on a single @types/react 19.1.x, not 19.2.x.
---

# @types/react must stay on 19.1.x monorepo-wide

The workspace catalog pins `react`/`react-dom` to `19.1.0` (exact, required by
Expo 54 / react-native 0.81). `@types/react` and `@types/react-dom` must be a
single `~19.1.x` version across every artifact — set in `pnpm-workspace.yaml`
`catalog:` and referenced via `catalog:` everywhere (web + mobile).

**Why:** Two problems if versions diverge:
1. Duplicate copies (e.g. mobile pinned 19.1 while catalog was 19.2) make TS
   report "Two different types with this name exist, but they are unrelated" in
   vendored shadcn UI (the design Canvas / mockup-sandbox), blocking the build.
2. Bumping the whole repo to `@types/react` 19.2 (to dedup upward) breaks the
   Expo app: react-native/expo lib types are written against 19.1, so 19.2's
   changed Component/ReactNode types yield "X cannot be used as a JSX component"
   and "children does not exist on ...Props" (seen on BlurView,
   GestureHandlerRootView, NativeTabs). The runtime react is 19.1.0, so 19.1
   types are the correct match.

**How to apply:** keep `@types/react`/`@types/react-dom` at `~19.1.x` in the
catalog and `catalog:` in each package.json. After changing, `pnpm install`
then `pnpm prune` (a stale `@types+react@19.2.x` store dir can linger and look
like a duplicate even when the lockfile is clean). Verify with
`find node_modules/.pnpm -maxdepth 1 -name '@types+react@*'` → one entry.
