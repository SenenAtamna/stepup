import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const candidates = [
  path.resolve("node_modules/vitest/vitest.mjs"),
  path.resolve("../../node_modules/vitest/vitest.mjs"),
];
const runner = candidates.find(existsSync);

if (!runner) {
  console.error("Vitest is not installed in the API workspace or workspace root.");
  process.exit(1);
}

const result = spawnSync(
  process.execPath,
  [runner, "run", ...process.argv.slice(2)],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      EMAIL_DELIVERY_DISABLED: process.env.EMAIL_DELIVERY_DISABLED ?? "1",
    },
  },
);

process.exit(result.status ?? 1);