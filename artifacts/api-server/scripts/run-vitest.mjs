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

const testArgs = process.argv.slice(2);
const excludesPattern = (pattern) => testArgs.some((argument, index) =>
  argument === "--exclude" && testArgs[index + 1] === pattern
) || testArgs.includes(`--exclude=${pattern}`);
const isSecretFreeUnitRun =
  excludesPattern("**/*.integration.test.ts") &&
  excludesPattern("**/*.e2e.test.ts");
const testEnv = {
  ...process.env,
  EMAIL_DELIVERY_DISABLED: process.env.EMAIL_DELIVERY_DISABLED ?? "1",
  // Automated tests must never send prompts to the live AI provider.
  // A live AI check, if ever needed, must be started separately and
  // explicitly rather than being part of the default test suite.
  AI_LIVE_TESTS_DISABLED: process.env.AI_LIVE_TESTS_DISABLED ?? "1",
};

if (isSecretFreeUnitRun) {
  // Only the explicitly secret-free unit-test invocation receives these
  // fallbacks. Existing values and optional integration runs remain untouched.
  testEnv.APP_PUBLIC_URL ||= "https://stepupapp.co";
  testEnv.DATABASE_URL ||=
    "postgresql://unit_test:unit_test@127.0.0.1:54329/stepup_unit_test_stub";
}

const result = spawnSync(
  process.execPath,
  [runner, "run", ...testArgs],
  {
    stdio: "inherit",
    env: testEnv,
  },
);

process.exit(result.status ?? 1);