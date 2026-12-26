import { afterEach, describe, expect, it, vi } from "vitest";

const flowMocks = vi.hoisted(() => ({
  sequence: [] as string[],
  private: vi.fn(),
  organization: vi.fn(),
}));

vi.mock("../src/lib/qa-agent/private-flows", () => ({
  runPrivateWorkspaceQaFlows: flowMocks.private,
}));

vi.mock("../src/lib/qa-agent/organization-flows", () => ({
  runOrganizationWorkspaceQaFlows: flowMocks.organization,
}));

import { runClientWorkspaceQaFlows } from "../src/lib/qa-agent/client-flows";
import type { QaClientFlowFixtures } from "../src/lib/qa-agent/client-flows";
import {
  createSafeQaReport,
  runFullTechnicalQaAgent,
  type QaAgentDrivers,
  type QaAgentFixtures,
} from "../src/lib/qa-agent/orchestrator";
import { QaRunRecorder } from "../src/lib/qa-agent/recorder";
import { buildQaAgentSummaryEmail } from "../src/lib/qa-agent/report-email";
import type { QaAgentSession } from "../src/lib/qa-agent/session";
import type { QaActionRecord, QaAgentSummary, QaRunJournal } from "../src/lib/qa-agent/types";

function makeSession(): QaAgentSession {
  const timestamp = "2026-12-26T10:00:00.000Z";
  const actions: QaActionRecord[] = [];
  const journal: QaRunJournal = {
    version: 1,
    runId: "123e4567-e89b-42d3-a456-426614174000",
    runTag: "qa-orchestrator-test",
    startedAt: timestamp,
    updatedAt: timestamp,
    authUserIds: [],
    profileIds: [],
    privateChildIds: [],
    organizationIds: [],
    organizationChildIds: [],
    databaseRows: [],
    storageObjects: [],
    actions,
    cleanup: {
      status: "pending",
      storage: "pending",
      database: "pending",
      auth: "pending",
      errors: [],
    },
  };
  return {
    journal,
    admin: {} as QaAgentSession["admin"],
    recorder: new QaRunRecorder(actions, () => new Date(timestamp)),
    therapist: null,
    async provisionAnonymousQaTherapist() {
      flowMocks.sequence.push("provision");
      this.therapist = { userId: "qa-user", accessToken: "access", refreshToken: "refresh" };
      return this.therapist;
    },
    async recordChild() {},
    async recordOrganization() {},
    async recordOrganizationTeamMember() {},
    async recordDatabaseRow() {},
    async recordStorageObject() {},
    async cleanup() {
      flowMocks.sequence.push("cleanup");
      journal.cleanup = {
        status: "confirmed",
        storage: "confirmed",
        database: "confirmed",
        auth: "confirmed",
        errors: [],
      };
    },
  };
}

const clientFixtures: QaClientFlowFixtures = {
  appUrl: "http://127.0.0.1:5173",
  printPath: "/child/child-1/preparation/prep-1/worksheet",
  printExpectedText: "הכנת מפגש",
  childName: "ילד בדיקה",
  csvPath: "/admin/users",
  csvButtonName: "ייצוא CSV",
  csvExpectedHeaders: ["שם", "סטטוס"],
};

const fixtures = {
  private: {},
  organization: {},
  client: clientFixtures,
} as unknown as QaAgentFixtures;

function clientDriver(): NonNullable<QaAgentDrivers["client"]> {
  return {
    async reloadAuthenticatedPage() {
      flowMocks.sequence.push("browser-reload");
      return { sessionUserId: "qa-user", consoleErrors: [], failedRequests: [] };
    },
    async inspectPrintHtml() {
      flowMocks.sequence.push("browser-print");
      return {
        html: '<html lang="he" dir="rtl"><body>הכנת מפגש לילד בדיקה</body></html>',
        text: "הכנת מפגש לילד בדיקה",
        direction: "rtl",
        consoleErrors: [],
        failedRequests: [],
      };
    },
    async exportCsv() {
      flowMocks.sequence.push("browser-csv");
      return {
        text: "שם,סטטוס\nילד בדיקה,פעיל",
        fileName: "users.csv",
        contentType: "text/csv;charset=utf-8",
      };
    },
  };
}

function resetMocks(): void {
  flowMocks.sequence.length = 0;
  flowMocks.private.mockReset();
  flowMocks.organization.mockReset();
}

function installSuccessfulFlowMocks(): void {
  flowMocks.private.mockImplementation(async ({ session }: { session: QaAgentSession }) => {
    flowMocks.sequence.push("private");
    for (let index = 0; index < 9; index += 1) {
      session.recorder.record({
        module: index < 3 ? "תיק פרטי" : "קבצים פרטיים",
        action: `בדיקה פרטית ${index + 1}`,
        status: "confirmed",
        durationMs: 2,
        confirmation: "אושר",
        fileVerified: index >= 3,
      });
    }
    return {
      childId: "child-1",
      preparationId: "prep-1",
      recordedSteps: 9,
      verifiedFileFlows: 6,
      journal: session.journal,
    };
  });
  flowMocks.organization.mockImplementation(async ({ session }: { session: QaAgentSession }) => {
    flowMocks.sequence.push("organization");
    for (let index = 0; index < 8; index += 1) {
      session.recorder.record({
        module: index < 4 ? "מרחב ארגוני" : "מסמכי ארגון",
        action: `בדיקה ארגונית ${index + 1}`,
        status: "confirmed",
        durationMs: 3,
        confirmation: "אושר",
        fileVerified: index >= 4,
      });
    }
    return {
      organizationId: "org-1",
      childId: "org-child-1",
      recordedSteps: 8,
      verifiedFileFlows: 4,
      journal: session.journal,
    };
  });
}

afterEach(resetMocks);

describe("QA agent orchestration and browser checks", () => {
  it("runs private, organization, browser, cleanup, then report delivery in order", async () => {
    installSuccessfulFlowMocks();
    const session = makeSession();
    const result = await runFullTechnicalQaAgent({
      session,
      drivers: { private: {} as never, organization: {} as never, client: clientDriver() },
      fixtures,
      now: () => new Date("2026-12-26T10:01:00.000Z"),
      async sendSummary(summary) {
        expect(summary.cleanup.status).toBe("confirmed");
        const email = buildQaAgentSummaryEmail(summary);
        expect(email.html).toContain("בדיקה פרטית");
        expect(email.html).toContain("בדיקה ארגונית");
        expect(email.html).toContain("Storage: confirmed");
        expect(email.metrics.verifiedFiles).toBe(12);
        flowMocks.sequence.push("email");
        return { status: "sent", metrics: {} as never };
      },
    });

    expect(result).toMatchObject({
      status: "passed",
      privateSteps: 9,
      organizationSteps: 8,
      clientBrowserSteps: 3,
      totalFileFlowsInspected: 12,
      browserSkipped: false,
      emailStatus: "sent",
    });
    expect(flowMocks.sequence).toEqual([
      "provision",
      "private",
      "organization",
      "browser-reload",
      "browser-print",
      "browser-csv",
      "cleanup",
      "email",
    ]);
    expect(result.summary.actions.some((action) => action.fileVerified)).toBe(true);
  });

  it("runs only the private flow when the private scope is selected", async () => {
    installSuccessfulFlowMocks();
    const session = makeSession();
    const result = await runFullTechnicalQaAgent({
      scope: "private",
      session,
      drivers: { private: {} as never, organization: {} as never, client: clientDriver() },
      fixtures,
      noEmail: true,
    });

    expect(result).toMatchObject({
      status: "passed",
      privateSteps: 9,
      organizationSteps: 0,
      clientBrowserSteps: 0,
      totalFileFlowsInspected: 6,
      browserSkipped: true,
      emailStatus: "not_requested",
    });
    expect(flowMocks.sequence).toEqual(["provision", "private", "cleanup"]);
    expect(flowMocks.organization).not.toHaveBeenCalled();
    expect(session.journal.actions.some((action) => action.action === "כניסה ורענון סשן בדפדפן")).toBe(false);
  });

  it("runs the organization module alone for organization scope", async () => {
    installSuccessfulFlowMocks();
    const session = makeSession();
    const result = await runFullTechnicalQaAgent({
      scope: "organization",
      session,
      drivers: { private: {} as never, organization: {} as never },
      fixtures,
      noEmail: true,
    });

    expect(result).toMatchObject({
      status: "passed",
      privateSteps: 0,
      organizationSteps: 8,
      clientBrowserSteps: 0,
      browserSkipped: true,
    });
    expect(flowMocks.sequence).toEqual(["provision", "organization", "cleanup"]);
    expect(flowMocks.private).not.toHaveBeenCalled();
  });

  it("runs the client module without invoking private or organization flows", async () => {
    const session = makeSession();
    const result = await runFullTechnicalQaAgent({
      scope: "client",
      session,
      drivers: { private: {} as never, organization: {} as never, client: clientDriver() },
      fixtures,
      noEmail: true,
    });

    expect(result).toMatchObject({
      status: "passed",
      privateSteps: 0,
      organizationSteps: 0,
      clientBrowserSteps: 3,
      totalFileFlowsInspected: 2,
      browserSkipped: false,
    });
    expect(flowMocks.sequence).toEqual(["provision", "browser-reload", "browser-print", "browser-csv", "cleanup"]);
    expect(flowMocks.private).not.toHaveBeenCalled();
    expect(flowMocks.organization).not.toHaveBeenCalled();
  });

  it("cleans resources and only then sends a failure report after a flow throws", async () => {
    flowMocks.private.mockRejectedValue(new Error("private check failed"));
    const session = makeSession();
    const sendSummary = vi.fn(async (summary: QaAgentSummary) => {
      flowMocks.sequence.push("email");
      expect(summary.cleanup.status).toBe("confirmed");
      const email = buildQaAgentSummaryEmail(summary);
      expect(email.subject).toContain("QA נכשל");
      expect(email.text).toContain("private check failed");
      return { status: "sent" as const, metrics: {} as never };
    });
    const result = await runFullTechnicalQaAgent({
      session,
      drivers: { private: {} as never, organization: {} as never },
      fixtures,
      sendSummary,
    });

    expect(result.status).toBe("failed");
    expect(result.errors).toContain("private check failed");
    expect(flowMocks.sequence).toEqual(["provision", "cleanup", "email"]);
    expect(sendSummary).toHaveBeenCalledTimes(1);
  });

  it("temporarily enables only the final live summary email and restores delivery guards", async () => {
    installSuccessfulFlowMocks();
    const session = makeSession();
    const guardedVariables = [
      "EMAIL_DELIVERY_TEST_MODE",
      "EMAIL_DELIVERY_DISABLED",
      "EMAIL_DELIVERY_CAPTURE_FILE",
    ] as const;
    const previousValues = new Map(guardedVariables.map((name) => [name, process.env[name]]));
    process.env.EMAIL_DELIVERY_TEST_MODE = "1";
    process.env.EMAIL_DELIVERY_DISABLED = "1";
    process.env.EMAIL_DELIVERY_CAPTURE_FILE = "/tmp/qa-capture.json";
    const sendSummary = vi.fn(async (summary: QaAgentSummary) => {
      expect(summary.cleanup.status).toBe("confirmed");
      expect(flowMocks.sequence.at(-1)).toBe("cleanup");
      expect(guardedVariables.every((name) => process.env[name] === undefined)).toBe(true);
      flowMocks.sequence.push("live-email");
      return { status: "sent" as const, metrics: {} as never };
    });

    try {
      const result = await runFullTechnicalQaAgent({
        session,
        drivers: { private: {} as never, organization: {} as never },
        fixtures,
        liveEmail: true,
        sendSummary,
      });
      expect(result).toMatchObject({ status: "passed", emailStatus: "sent" });
      expect(flowMocks.sequence.at(-1)).toBe("live-email");
      expect(sendSummary).toHaveBeenCalledTimes(1);
      expect(process.env.EMAIL_DELIVERY_TEST_MODE).toBe("1");
      expect(process.env.EMAIL_DELIVERY_DISABLED).toBe("1");
      expect(process.env.EMAIL_DELIVERY_CAPTURE_FILE).toBe("/tmp/qa-capture.json");
    } finally {
      for (const name of guardedVariables) {
        const previous = previousValues.get(name);
        if (previous === undefined) delete process.env[name];
        else process.env[name] = previous;
      }
    }
  });

  it("does not send a live summary unless cleanup is confirmed", async () => {
    installSuccessfulFlowMocks();
    const session = makeSession();
    session.cleanup = async () => {
      flowMocks.sequence.push("cleanup");
      session.journal.cleanup = {
        status: "failed",
        storage: "failed",
        database: "confirmed",
        auth: "confirmed",
        errors: ["cleanup failed"],
      };
    };
    const sendSummary = vi.fn(async () => ({ status: "sent" as const, metrics: {} as never }));

    const result = await runFullTechnicalQaAgent({
      session,
      drivers: { private: {} as never, organization: {} as never },
      fixtures,
      liveEmail: true,
      sendSummary,
    });

    expect(result).toMatchObject({ status: "failed", emailStatus: "not_requested" });
    expect(result.errors).toContain("דוח הסיכום לא נשלח כי ניקוי המשאבים לא אומת");
    expect(sendSummary).not.toHaveBeenCalled();
  });

  it("reports cleanup failure and returns failed after the cleanup attempt", async () => {
    installSuccessfulFlowMocks();
    const session = makeSession();
    session.cleanup = async () => {
      flowMocks.sequence.push("cleanup");
      session.journal.cleanup = {
        status: "failed",
        storage: "failed",
        database: "confirmed",
        auth: "confirmed",
        errors: ["מחיקת Storage נכשלה"],
      };
      throw new Error("cleanup failed");
    };
    const result = await runFullTechnicalQaAgent({
      session,
      drivers: { private: {} as never, organization: {} as never },
      fixtures,
      async sendSummary(summary) {
        expect(summary.cleanup.status).toBe("failed");
        const email = buildQaAgentSummaryEmail(summary);
        expect(email.subject).toContain("QA נכשל");
        expect(email.html).toContain("Storage: failed");
        expect(email.html).toContain("מחיקת Storage נכשלה");
        flowMocks.sequence.push("email");
        return { status: "sent", metrics: {} as never };
      },
    });

    expect(result.status).toBe("failed");
    expect(result.errors).toContain("cleanup failed");
    expect(flowMocks.sequence.at(-2)).toBe("cleanup");
    expect(flowMocks.sequence.at(-1)).toBe("email");
  });

  it("redacts private identifiers, URLs, addresses, and token-like values from disk reports", () => {
    const session = makeSession();
    session.recorder.record({
      module: "בדיקה",
      action: "כשל",
      status: "failed",
      durationMs: 1,
      confirmation: "https://private.example/path",
      error: "user@example.test eyJabcdefghijklmnop.abcdefghijklmnop 123e4567-e89b-42d3-a456-426614174000",
    });
    session.journal.cleanup.errors.push("ניקוי נכשל ב-https://private.example/cleanup");
    const safe = createSafeQaReport({
      status: "failed",
      runId: session.journal.runId,
      privateSteps: 0,
      organizationSteps: 0,
      clientBrowserSteps: 0,
      totalFileFlowsInspected: 0,
      browserSkipped: true,
      emailStatus: "not_requested",
      summary: {
        runId: session.journal.runId,
        startedAt: session.journal.startedAt,
        finishedAt: session.journal.startedAt,
        actions: session.journal.actions,
        cleanup: session.journal.cleanup,
      },
      errors: [],
    });
    const serialized = JSON.stringify(safe);
    expect(serialized).not.toContain("private.example");
    expect(serialized).not.toContain("user@example.test");
    expect(serialized).not.toContain("eyJabcdefghijklmnop");
    expect(serialized).not.toContain("private.example/cleanup");
    expect(serialized).toContain("[מזהה הוסר]");
  });

  it.each([
    ["undefined", "<html>undefined</html>", "הכנת מפגש לילד בדיקה", /ערך חסר/],
    ["empty HTML", "", "הכנת מפגש לילד בדיקה", /תצוגת ההדפסה ריקה/],
    ["empty text", "<html><body></body></html>", "", /תצוגת ההדפסה ריקה/],
  ])("rejects invalid print output (%s)", async (_label, html, text, expectedError) => {
    const session = makeSession();
    session.therapist = { userId: "qa-user", accessToken: "access", refreshToken: "refresh" };
    await expect(runClientWorkspaceQaFlows({
      session,
      fixtures: clientFixtures,
      driver: {
        ...clientDriver(),
        async inspectPrintHtml() {
          return {
            html,
            text,
            direction: "rtl",
            consoleErrors: [],
            failedRequests: [],
          };
        },
      },
    })).rejects.toThrow(expectedError);
    expect(session.journal.actions.some((action) => action.status === "failed")).toBe(true);
  });
});
