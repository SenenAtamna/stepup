import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const baselinePath = resolve(root, "scripts/any-baseline.json");
const sourceExtension = /\.(?:[cm]?[jt]sx?)$/i;
const explicitAnyPatterns = [
  /:\s*any\b/g,
  /\bas\s+any\b/g,
  /<any>/g,
];
const anyTokenPattern = /\bany\b/g;

function sourceFiles() {
  const output = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: root },
  );
  return output
    .toString("utf8")
    .split("\0")
    .filter((file) => file
      && sourceExtension.test(file)
      && existsSync(resolve(root, file))
      && /^(?:artifacts|lib|scripts)\//.test(file)
      && file !== "scripts/check-any-baseline.mjs"
      && !/(?:^|\/)(?:node_modules|dist|build|coverage|static-build|generated-artifacts)(?:\/|$)/.test(file))
    .sort();
}

function countExplicitAny(source) {
  return explicitAnyPatterns.reduce(
    (total, pattern) => total + [...source.matchAll(pattern)].length,
    0,
  );
}

function countAnyTokens(source) {
  return [...source.matchAll(anyTokenPattern)].length;
}

const files = sourceFiles();
const counts = Object.fromEntries(
  files.flatMap((file) => {
    const count = countAnyTokens(readFileSync(resolve(root, file), "utf8"));
    return count > 0 ? [[file, count]] : [];
  }),
);

if (process.argv.includes("--write")) {
  writeFileSync(
    baselinePath,
    `${JSON.stringify({
      description: "Per-file any-token ceilings; new or increased occurrences fail lint.",
      counts,
    }, null, 2)}\n`,
  );
  console.log(`Wrote explicit-any baseline for ${Object.keys(counts).length} files.`);
  process.exit(0);
}

const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
const failures = [];
let total = 0;

for (const file of files) {
  const source = readFileSync(resolve(root, file), "utf8");
  const count = countAnyTokens(source);
  const allowed = baseline.counts[file] ?? 0;
  total += countExplicitAny(source);
  if (count > allowed) {
    failures.push(`${file}: ${count} explicit any occurrence(s), baseline allows ${allowed}`);
  }
}

if (failures.length) {
  console.error("Explicit-any baseline exceeded:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  `Explicit-any baseline passed: ${total} occurrence(s) across ${Object.keys(baseline.counts).length} baseline file(s).`,
);
