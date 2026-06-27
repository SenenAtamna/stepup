import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Guard against the monorepo resolving more than one @types/react (or
 * @types/react-dom) version. Two copies make TypeScript report
 * "Two different types with this name exist, but they are unrelated" in vendored
 * React components, breaking the whole-project typecheck. The fix is to keep a
 * single version pinned in the pnpm-workspace.yaml catalog and referenced via
 * `catalog:` in every package.json.
 */
const here = dirname(fileURLToPath(import.meta.url));
const lockPath = process.argv[2]
  ? resolve(process.cwd(), process.argv[2])
  : resolve(here, "../../pnpm-lock.yaml");
const lock = readFileSync(lockPath, "utf8");

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function distinctVersions(pkg: string): string[] {
  const re = new RegExp(`${escapeRegExp(pkg)}@(\\d+\\.\\d+\\.\\d+)`, "g");
  const versions = new Set<string>();
  for (const match of lock.matchAll(re)) {
    versions.add(match[1]);
  }
  return [...versions].sort();
}

const packages = ["@types/react", "@types/react-dom"];
let failed = false;

for (const pkg of packages) {
  const versions = distinctVersions(pkg);
  if (versions.length > 1) {
    failed = true;
    console.error(`✗ Multiple ${pkg} versions resolved: ${versions.join(", ")}`);
  } else {
    console.log(`✓ ${pkg} resolves to a single version: ${versions[0] ?? "(none)"}`);
  }
}

if (failed) {
  console.error(
    "\nThe monorepo must resolve a single @types/react family. Pin the version " +
      "in the pnpm-workspace.yaml catalog (kept at ~19.1.x to match the " +
      "react@19.1.0 runtime / Expo) and reference `catalog:` in every " +
      "package.json, then `pnpm install`.",
  );
  process.exit(1);
}

console.log("\nReact type definitions are deduplicated.");
