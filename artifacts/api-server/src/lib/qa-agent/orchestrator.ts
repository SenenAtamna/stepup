import { createQaAgentSession, type QaAgentSession } from "./session";
import { runPrivateWorkspaceQaFlows, type QaPrivateFlowDriver, type QaPrivateFlowFixtures } from "./private-flows";
import {
  runOrganizationWorkspaceQaFlows,
  type QaOrganizationFlowDriver,
  type QaOrganizationFlowFixtures,
} from "./organization-flows";
import {
  runClientWorkspaceQaFlows,
  type QaClientFlowDriver,
  type QaClientFlowFixtures,
} from "./client-flows";
import { sendQaAgentSummaryEmail } from "./report-email";
import type { QaAgentSummary } from "./types";

export type QaAgentDrivers = {
  private: QaPrivateFlowDriver;
  organization: QaOrganizationFlowDriver;
  client?: QaClientFlowDriver;
};

export type QaAgentFixtures = {
  private: QaPrivateFlowFixtures;
  organization: QaOrganizationFlowFixtures;
  client: QaClientFlowFixtures | ((input: {
    childId: string;
    preparationId: string;
  }) => QaClientFlowFixtures);
};

export type QaFullRunResult = {
  status: "passed" | "failed";
  runId: string;
  privateSteps: number;
  organizationSteps: number;
  clientBrowserSteps: number;
  totalFileFlowsInspected: number;
  browserSkipped: boolean;
  emailStatus: "sent" | "disabled" | "missing_configuration" | "not_requested" | "failed";
  summary: QaAgentSummary;
  errors: string[];
};

type SummarySender = typeof sendQaAgentSummaryEmail;

/**
 * Coordinates the three QA modules and sends the final report only after the
 * isolated run's Storage, database, and Auth cleanup has returned.
 */
export async function runFullTechnicalQaAgent(input: {
  drivers: QaAgentDrivers;
  fixtures: QaAgentFixtures;
  noEmail?: boolean;
  session?: QaAgentSession;
  createSession?: typeof createQaAgentSession;
  sendSummary?: SummarySender;
  now?: () => Date;
}): Promise<QaFullRunResult> {
  const now = input.now ?? (() => new Date());
  const createSession = input.createSession ?? createQaAgentSession;
  const session = input.session ?? await createSession();
  const errors: string[] = [];
  let privateSteps = 0;
  let organizationSteps = 0;
  let clientBrowserSteps = 0;
  let fileFlows = 0;
  let browserSkipped = !input.drivers.client;

  try {
    await session.provisionAnonymousQaTherapist();
    const privateResult = await runPrivateWorkspaceQaFlows({
      session,
      driver: input.drivers.private,
      fixtures: input.fixtures.private,
    });
    privateSteps = privateResult.recordedSteps;
    fileFlows += privateResult.verifiedFileFlows;

    const organizationResult = await runOrganizationWorkspaceQaFlows({
      session,
      driver: input.drivers.organization,
      fixtures: input.fixtures.organization,
    });
    organizationSteps = organizationResult.recordedSteps;
    fileFlows += organizationResult.verifiedFileFlows;

    const clientResult = await runClientWorkspaceQaFlows({
      session,
      driver: input.drivers.client,
      fixtures: typeof input.fixtures.client === "function"
        ? input.fixtures.client({
            childId: privateResult.childId,
            preparationId: privateResult.preparationId,
          })
        : input.fixtures.client,
    });
    clientBrowserSteps = clientResult.recordedSteps;
    fileFlows += clientResult.verifiedFileFlows;
    browserSkipped = clientResult.browserSkipped;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    errors.push(message.slice(0, 500));
    session.recorder.record({
      module: "מתזמר סוכן QA",
      action: "השלמת מודולי הבדיקה",
      status: "failed",
      durationMs: 0,
      confirmation: "הבדיקה הכוללת נעצרה וניקוי המשאבים יבוצע",
      error: message,
    });
  } finally {
    try {
      await session.cleanup();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(message.slice(0, 500));
    }
  }

  const finishedAt = now().toISOString();
  const summary: QaAgentSummary = {
    runId: session.journal.runId,
    startedAt: session.journal.startedAt,
    finishedAt,
    actions: [...session.journal.actions],
    cleanup: {
      ...session.journal.cleanup,
      errors: [...session.journal.cleanup.errors],
    },
  };
  const actionFailure = summary.actions.some((action) => action.status === "failed");
  let emailStatus: QaFullRunResult["emailStatus"] = "not_requested";
  if (!input.noEmail) {
    try {
      const sent = await (input.sendSummary ?? sendQaAgentSummaryEmail)(summary);
      emailStatus = sent.status;
      if (sent.status === "missing_configuration") {
        errors.push("לא הוגדרה תיבת יעד או כתובת שולח לדוח");
      }
    } catch (error) {
      emailStatus = "failed";
      errors.push(error instanceof Error ? error.message.slice(0, 500) : "שליחת דוח QA נכשלה");
    }
  }
  const status = actionFailure
    || summary.cleanup.status !== "confirmed"
    || (emailStatus !== "sent" && emailStatus !== "disabled" && emailStatus !== "not_requested")
    ? "failed"
    : "passed";

  return {
    status,
    runId: session.journal.runId,
    privateSteps,
    organizationSteps,
    clientBrowserSteps,
    totalFileFlowsInspected: fileFlows,
    browserSkipped,
    emailStatus,
    summary,
    errors,
  };
}

/** Removes tokens, addresses, hosted URLs, and likely identifiers from disk reports. */
export function createSafeQaReport(result: QaFullRunResult): Record<string, unknown> {
  const redact = (value: string) => value
    .replace(/https?:\/\/\S+/giu, "[כתובת הוסרה]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/giu, "[כתובת הוסרה]")
    .replace(/\beyJ[a-zA-Z0-9_-]{16,}(?:\.[a-zA-Z0-9_-]+){0,2}\b/gu, "[ערך רגיש הוסר]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/giu, "[מזהה הוסר]")
    .slice(0, 500);
  return {
    status: result.status,
    runId: result.runId,
    totals: {
      privateSteps: result.privateSteps,
      organizationSteps: result.organizationSteps,
      clientBrowserSteps: result.clientBrowserSteps,
      totalFileFlowsInspected: result.totalFileFlowsInspected,
    },
    browserSkipped: result.browserSkipped,
    emailStatus: result.emailStatus,
    cleanup: result.summary.cleanup,
    actions: result.summary.actions.map((action) => ({
      module: redact(action.module),
      action: redact(action.action),
      status: action.status,
      confirmation: redact(action.confirmation),
      ...(action.error ? { error: redact(action.error) } : {}),
      fileVerified: action.fileVerified ?? false,
    })),
    errors: result.errors.map(redact),
  };
}
