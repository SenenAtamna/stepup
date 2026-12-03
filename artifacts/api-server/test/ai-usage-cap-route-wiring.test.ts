import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const routePath = (path: string) =>
  fileURLToPath(new URL(`../src/routes/${path}`, import.meta.url));

describe("AI usage cap route wiring", () => {
  it("uses the shared server check across user-facing AI route families", () => {
    const routeFiles = [
      "smart-content/index.ts",
      "annual-work-plans.ts",
      "adaptive-session-cycles.ts",
      "school-clinic.ts",
      "organization-ecological.ts",
      "admin-email-messages.ts",
    ];
    for (const path of routeFiles) {
      const source = readFileSync(routePath(path), "utf8");
      expect(source, path).toContain("enforceAiUsageCap");
    }
    const smartContentChecks =
      readFileSync(routePath("smart-content/index.ts"), "utf8").match(/enforceAiUsageCap\(/g)?.length ?? 0;
    const schoolClinicChecks =
      readFileSync(routePath("school-clinic.ts"), "utf8").match(/enforceAiUsageCap\(/g)?.length ?? 0;
    expect(smartContentChecks).toBeGreaterThanOrEqual(4);
    expect(schoolClinicChecks).toBeGreaterThanOrEqual(4);
  });

  it("checks caps only after reusable and active jobs have been returned", () => {
    const smartContent = readFileSync(routePath("smart-content/index.ts"), "utf8");
    const reusableLookup = smartContent.indexOf("const reusable = await findReusableJob");
    const activeLookup = smartContent.indexOf("const existing = findActiveJob");
    const newJobCapCheck = smartContent.indexOf(
      "// Existing jobs are returned above; enforce only before creating a new one.",
    );
    const durableRetryCapCheck = smartContent.indexOf(
      "if (!(await enforceAiUsageCap(user.id, res))) return;",
      smartContent.indexOf('router.post("/smart-content-jobs/:jobId/retry"'),
    );
    expect(reusableLookup).toBeGreaterThan(-1);
    expect(activeLookup).toBeGreaterThan(reusableLookup);
    expect(newJobCapCheck).toBeGreaterThan(activeLookup);
    expect(durableRetryCapCheck).toBeGreaterThan(
      smartContent.indexOf('if (durable.status !== "error")'),
    );

    const schoolClinic = readFileSync(routePath("school-clinic.ts"), "utf8");
    expect(schoolClinic).toContain("if (!activeDraftJob && !(await enforceAiUsageCap(auth.user.id, res))) return;");
    expect(schoolClinic).toContain('.eq("status", "running")');
  });
});
