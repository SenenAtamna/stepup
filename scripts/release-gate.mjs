import { existsSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { assertIsolatedTestProject } from "./sync-test-supabase-schema.mjs";

const root = process.cwd();
const blockers = [];
const publishedAnalyticsEvidence = [];
const warnings = [
  "Real-device mobile authentication and blocked-subscription checks still require human/device evidence (Tasks #7 and #74).",
];

const requiredLiveEnv = [
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_ANON_KEY",
  "SUPABASE_ACCESS_TOKEN",
];

const requiredTestSupabaseEnv = [
  "SUPABASE_TEST_URL",
  "SUPABASE_TEST_ANON_KEY",
  "SUPABASE_TEST_SERVICE_ROLE_KEY",
  "SUPABASE_TEST_PROJECT_REF",
];

const requiredFiles = [
  "package.json",
  "artifacts/api-server/test/rls-access-control.integration.test.ts",
  "artifacts/api-server/test/subscription-enforcement.integration.test.ts",
  "artifacts/api-server/test/session-preparation-contract.test.ts",
  "artifacts/api-server/test/redaction.test.ts",
  "scripts/sync-test-supabase-schema.mjs",
  "scripts/organization-browser-smoke.mjs",
  "scripts/organization-browser-smoke-cleanup.test.mjs",
  "artifacts/stepup/vite.config.ts",
];

const cleanBuildArtifacts = [
  {
    name: "StepUp web",
    filter: "@workspace/stepup",
    index: "artifacts/stepup/dist/public/index.html",
    outputDir: "artifacts/stepup/dist/public",
    expectedBase: "/",
    serverRoutes: ["/auth"],
  },
  {
    name: "StepUp pitch deck",
    filter: "@workspace/stepup-pitch-deck",
    index: "artifacts/stepup-pitch-deck/dist/public/index.html",
    outputDir: "artifacts/stepup-pitch-deck/dist/public",
    expectedBase: "/stepup-pitch-deck/",
  },
  {
    name: "StepUp promo video",
    filter: "@workspace/stepup-promo-video",
    index: "artifacts/stepup-promo-video/dist/public/index.html",
    outputDir: "artifacts/stepup-promo-video/dist/public",
    expectedBase: "/stepup-promo-video/",
  },
  {
    name: "Component preview",
    filter: "@workspace/mockup-sandbox",
    index: "artifacts/mockup-sandbox/dist/index.html",
    outputDir: "artifacts/mockup-sandbox/dist",
    expectedBase: "/__mockup",
  },
];

function displayCommand(command, args) {
  return [command, ...args].join(" ");
}

function runCommand(label, command, args, options = {}) {
  const rendered = displayCommand(command, args);
  console.log(`\n[release-gate] START ${label}`);
  console.log(`[release-gate] $ ${rendered}`);

  const captureOutput = options.captureOutput === true;
  const result = spawnSync(command, args, {
    cwd: root,
    env: options.env ?? process.env,
    stdio: captureOutput ? ["ignore", "pipe", "pipe"] : "inherit",
    timeout: options.timeout ?? 20 * 60 * 1000,
    encoding: "utf8",
  });

  if (captureOutput) {
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
  }

  if (result.error) {
    console.error(
      `[release-gate] ${label} failed to start: ${result.error.message}`,
    );
  }

  const passed = !result.error && result.status === 0;
  if (passed) {
    console.log(`[release-gate] PASS ${label}`);
  } else {
    const exitCode = result.error
      ? "start error"
      : `exit ${result.status ?? "unknown"}`;
    console.error(`[release-gate] BLOCKER ${label} (${exitCode})`);
    blockers.push(label);
  }
  return captureOutput
    ? {
        passed,
        stdout: result.stdout ?? "",
        stderr: result.stderr ?? "",
      }
    : passed;
}

function checkPreflight() {
  const missingEnv = requiredLiveEnv.filter((key) => !process.env[key]);
  if (missingEnv.length > 0) {
    blockers.push("Live Supabase credentials preflight");
    console.error(
      `[release-gate] BLOCKER Live Supabase credentials preflight (missing: ${missingEnv.join(", ")})`,
    );
  } else {
    console.log("[release-gate] PASS StepUp Supabase configuration preflight");
  }

  const missingTestEnv = requiredTestSupabaseEnv.filter(
    (key) => !process.env[key],
  );
  if (missingTestEnv.length > 0) {
    blockers.push("Isolated test Supabase project preflight");
    console.error(
      `[release-gate] BLOCKER Isolated test Supabase project preflight (missing: ${missingTestEnv.join(", ")}). Database-writing tests are disabled until a separate test project is configured.`,
    );
  } else {
    try {
      assertIsolatedTestProject(
        process.env.SUPABASE_TEST_URL,
        process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL,
        process.env.SUPABASE_TEST_PROJECT_REF,
      );
      console.log("[release-gate] PASS isolated test Supabase project preflight");
    } catch (error) {
      blockers.push("Isolated test Supabase project preflight");
      console.error(
        `[release-gate] BLOCKER Isolated test Supabase project preflight (${error instanceof Error ? error.message : String(error)})`,
      );
    }
  }

  const missingFiles = requiredFiles.filter(
    (file) => !existsSync(path.join(root, file)),
  );
  if (missingFiles.length > 0) {
    blockers.push("Release contract files preflight");
    console.error(
      `[release-gate] BLOCKER Release contract files preflight (missing: ${missingFiles.join(", ")})`,
    );
  } else {
    console.log("[release-gate] PASS Release contract files preflight");
  }
}

function testSupabaseEnv() {
  return {
    ...process.env,
    SUPABASE_PRODUCTION_URL:
      process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_URL: process.env.SUPABASE_TEST_URL,
    VITE_SUPABASE_ANON_KEY: process.env.SUPABASE_TEST_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_TEST_SERVICE_ROLE_KEY,
  };
}

function verifyBuiltIndex(artifact) {
  const indexPath = path.join(root, artifact.index);
  if (!existsSync(indexPath)) {
    blockers.push(`${artifact.name} asset-path verification`);
    console.error(
      `[release-gate] BLOCKER ${artifact.name} asset-path verification (missing ${artifact.index})`,
    );
    return;
  }

  const html = readFileSync(indexPath, "utf8");
  const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((match) => match[1])
    .filter(
      (url) =>
        url &&
        !/^[a-z][a-z0-9+.-]*:/i.test(url) &&
        !url.startsWith("//") &&
        !url.startsWith("#"),
    );
  const invalid = urls.filter((url) => !url.startsWith(artifact.expectedBase));
  if (invalid.length > 0) {
    blockers.push(`${artifact.name} asset-path verification`);
    console.error(
      `[release-gate] BLOCKER ${artifact.name} asset-path verification (invalid paths: ${invalid.join(", ")})`,
    );
    return;
  }

  const missing = urls
    .filter((url) => !artifact.serverRoutes?.includes(url))
    .map((url) => {
      const pathWithoutQuery = url.split(/[?#]/, 1)[0];
      const relativePath =
        artifact.expectedBase === "/"
          ? pathWithoutQuery.replace(/^\/+/, "")
          : pathWithoutQuery
              .slice(artifact.expectedBase.length)
              .replace(/^\/+/, "");
      return {
        url,
        file: path.join(root, artifact.outputDir, relativePath),
      };
    })
    .filter(({ file }) => !existsSync(file));
  if (missing.length > 0) {
    blockers.push(`${artifact.name} asset existence verification`);
    console.error(
      `[release-gate] BLOCKER ${artifact.name} asset existence verification (missing: ${missing.map(({ url }) => url).join(", ")})`,
    );
    return;
  }

  console.log(
    `[release-gate] PASS ${artifact.name} asset-path verification (${urls.length} local asset paths exist)`,
  );
}

function runCleanArtifactBuilds() {
  const cleanEnv = { ...process.env };
  delete cleanEnv.PORT;
  delete cleanEnv.BASE_PATH;

  for (const artifact of cleanBuildArtifacts) {
    const outputDir = path.join(root, artifact.outputDir);
    rmSync(outputDir, { recursive: true, force: true });
    console.log(`[release-gate] Cleared ${artifact.outputDir}`);
    const passed = runCommand(
      `Clean-shell build: ${artifact.name}`,
      "pnpm",
      ["--filter", artifact.filter, "run", "build"],
      { env: cleanEnv },
    );
    if (passed) verifyBuiltIndex(artifact);
  }
}

function runPublishedAnalyticsSmoke() {
  if (!process.env.STEPUP_PRODUCTION_URL) {
    warnings.push(
      "Published analytics smoke check was not run; set STEPUP_PRODUCTION_URL after publishing to verify the live bundle.",
    );
    console.log(
      "[release-gate] WARN Published analytics smoke check skipped (STEPUP_PRODUCTION_URL is not set)",
    );
    return;
  }

  const result = runCommand(
    "Published StepUp analytics smoke check",
    "pnpm",
    ["exec", "node", "scripts/production-analytics-smoke.mjs"],
    { captureOutput: true },
  );
  const output = `${result.stdout}\n${result.stderr}`;
  publishedAnalyticsEvidence.push(
    ...new Set(
      output
        .split(/\r?\n/)
        .filter((line) =>
          line.startsWith("[production-analytics-smoke] EVIDENCE "),
        )
        .map((line) =>
          line.replace("[production-analytics-smoke] ", "").trim(),
        ),
    ),
  );
}

console.log("[release-gate] StepUp release safety gate");
console.log(`[release-gate] Root: ${root}`);
console.log(
  "[release-gate] Blocking checks run to completion before the final decision.",
);

checkPreflight();

if (blockers.length === 0) {
  const testSchemaReady = runCommand(
    "Synchronize test Supabase schema",
    "pnpm",
    ["run", "sync:test-schema"],
    { env: testSupabaseEnv() },
  );
  runCommand("Workspace typecheck", "pnpm", ["run", "typecheck"]);
  runCommand("Web regression suite", "pnpm", [
    "--filter",
    "@workspace/stepup",
    "run",
    "test",
  ]);
  runCommand("Organization browser-smoke cleanup regression test", "pnpm", [
    "run",
    "test:organization-browser-cleanup",
  ]);
  runCommand("Signup consent and validation browser smoke", "pnpm", [
    "run",
    "join:browser-smoke",
  ]);
  if (testSchemaReady) {
    runCommand(
      "API security, subscription, AI-contract, and redaction tests",
      "pnpm",
      [
        "--filter",
        "@workspace/api-server",
        "exec",
        "vitest",
        "run",
        "test/subscription.test.ts",
        "test/subscription-enforcement.integration.test.ts",
        "test/children-limit.integration.test.ts",
        "test/rls-access-control.integration.test.ts",
        "test/session-preparation-contract.test.ts",
        "test/redaction.test.ts",
        "test/invite-user.test.ts",
        "test/admin-subscription.test.ts",
        "test/admin-support-messages.integration.test.ts",
        "test/admin-email-messages.integration.test.ts",
        "test/admin-ai-usage.integration.test.ts",
      ],
      { env: testSupabaseEnv() },
    );
    runCommand(
      "Authenticated organization patient browser smoke",
      "pnpm",
      ["run", "organization:browser-smoke"],
      // The combined multi-profession flow includes retries, reloads, fresh
      // browser sessions and remote fixture teardown. Leave time for cleanup
      // after its assertions pass; retain a finite overall deadline.
      { timeout: 10 * 60 * 1000, env: testSupabaseEnv() },
    );
    runCommand(
      "Age-three ecological TALA save and reopen browser smoke",
      "pnpm",
      ["run", "ecological:age-three-browser-smoke"],
      {
        timeout: 5 * 60 * 1000,
        env: {
          ...testSupabaseEnv(),
          ORGANIZATION_BROWSER_SMOKE_SCOPE: "ecological-age-three",
        },
      },
    );
    runCommand(
      "Secure document delivery browser smoke",
      "pnpm",
      ["run", "document:browser-smoke"],
      { timeout: 5 * 60 * 1000, env: testSupabaseEnv() },
    );
  } else {
    console.error(
      "[release-gate] SKIP API integration tests because the test schema did not synchronize",
    );
  }
  runCommand("API production build", "pnpm", [
    "--filter",
    "@workspace/api-server",
    "run",
    "build",
  ]);
  runCleanArtifactBuilds();
  runCommand(
    "Mobile production bundle",
    "pnpm",
    ["--filter", "@workspace/stepup-mobile", "run", "build"],
    {
      env: {
        ...process.env,
        // The managed mockup preview commonly occupies Expo's default 8081.
        // Use an isolated port so Expo never enters its interactive "use another
        // port?" prompt in a non-interactive release check.
        METRO_PORT: "19876",
      },
    },
  );
  runPublishedAnalyticsSmoke();
} else {
  console.error(
    "[release-gate] Preflight failed; protected checks were not started.",
  );
}

console.log("\n[release-gate] REPORT");
if (blockers.length === 0) {
  console.log("[release-gate] GO — all automated blocking checks passed.");
} else {
  console.error(
    `[release-gate] NO-GO — ${blockers.length} blocking check(s) failed:`,
  );
  for (const blocker of blockers) console.error(`  - ${blocker}`);
}

if (warnings.length > 0) {
  console.log("[release-gate] WARNINGS / MANUAL EVIDENCE:");
  for (const warning of warnings) console.log(`  - ${warning}`);
}

if (publishedAnalyticsEvidence.length > 0) {
  console.log("[release-gate] PUBLISHED ANALYTICS EVIDENCE:");
  for (const evidence of publishedAnalyticsEvidence) {
    console.log(`  - ${evidence}`);
  }
}

process.exitCode = blockers.length === 0 ? 0 : 1;
