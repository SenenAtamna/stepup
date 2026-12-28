import { createQaAgentSession, type QaAgentSession } from "./session";
import { runBrowserUiQaFlows, type QaUiBrowserDriver } from "./browser-ui-flows";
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
  ui?: QaUiBrowserDriver;
};

export type QaAgentScope = "private" | "organization" | "client" | "all";

export type QaAgentFixtures = {
  private: QaPrivateFlowFixtures;
  organization: QaOrganizationFlowFixtures;
  client: QaClientFlowFixtures | ((input: {
    childId: string;
    preparationId: string;
  }) => QaClientFlowFixtures);
};

export type QaAgentRuntime = {
  drivers: QaAgentDrivers;
  fixtures: QaAgentFixtures;
  prepareClient?(): Promise<{ childId: string; preparationId: string }>;
  close?(): Promise<void>;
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

async function sendWithLiveEmailEnabled(
  sender: SummarySender,
  summary: QaAgentSummary,
): ReturnType<SummarySender> {
  const guardedVariables = [
    "EMAIL_DELIVERY_TEST_MODE",
    "EMAIL_DELIVERY_DISABLED",
    "EMAIL_DELIVERY_CAPTURE_FILE",
  ] as const;
  const previousValues = new Map(guardedVariables.map((name) => [name, process.env[name]]));
  for (const name of guardedVariables) delete process.env[name];
  try {
    return await sender(summary);
  } finally {
    for (const name of guardedVariables) {
      const previous = previousValues.get(name);
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    }
  }
}

/**
 * Coordinates the three QA modules and sends the final report only after the
 * isolated run's Storage, database, and Auth cleanup has returned.
 */
export async function runFullTechnicalQaAgent(input: {
  drivers?: QaAgentDrivers;
  fixtures?: QaAgentFixtures;
  scope?: QaAgentScope;
  createRuntime?: (session: QaAgentSession) => Promise<QaAgentRuntime>;
  noEmail?: boolean;
  liveEmail?: boolean;
  session?: QaAgentSession;
  createSession?: typeof createQaAgentSession;
  sendSummary?: SummarySender;
  now?: () => Date;
}): Promise<QaFullRunResult> {
  const now = input.now ?? (() => new Date());
  const createSession = input.createSession ?? createQaAgentSession;
  const scope = input.scope ?? "all";
  const session = input.session ?? await createSession();
  const errors: string[] = [];
  let privateSteps = 0;
  let organizationSteps = 0;
  let clientBrowserSteps = 0;
  let fileFlows = 0;
  let browserSkipped = !input.drivers?.client;
  let runtime: QaAgentRuntime | undefined;

  try {
    await session.provisionAnonymousQaTherapist();
    runtime = input.createRuntime ? await input.createRuntime(session) : undefined;
    const drivers = runtime?.drivers ?? input.drivers;
    const fixtures = runtime?.fixtures ?? input.fixtures;
    if (!drivers || !fixtures) throw new Error("חסרים מתאמים או נתוני בדיקה לסוכן QA");
    const runPrivate = scope === "private" || scope === "all";
    const runOrganization = scope === "organization" || scope === "all";
    const runClient = scope === "client" || scope === "all";
    let privateResult: Awaited<ReturnType<typeof runPrivateWorkspaceQaFlows>> | undefined;

    if (runPrivate) {
      privateResult = await runPrivateWorkspaceQaFlows({
        session,
        driver: drivers.private,
        fixtures: fixtures.private,
      });
      privateSteps = privateResult.recordedSteps;
      fileFlows += privateResult.verifiedFileFlows;
    }

    if (runOrganization) {
      const organizationResult = await runOrganizationWorkspaceQaFlows({
        session,
        driver: drivers.organization,
        fixtures: fixtures.organization,
      });
      organizationSteps = organizationResult.recordedSteps;
      fileFlows += organizationResult.verifiedFileFlows;
    }

    if (runClient) {
      let dependencies = privateResult
        ? { childId: privateResult.childId, preparationId: privateResult.preparationId }
        : undefined;
      if (drivers.client && !dependencies && typeof fixtures.client === "function") {
        if (!runtime?.prepareClient) {
          throw new Error("בדיקת client דורשת הכנת תיק ופרטי מפגש זמניים");
        }
        const startedAt = now().getTime();
        dependencies = await runtime.prepareClient();
        session.recorder.record({
          module: "בדיקות דפדפן, הדפסה ו-CSV",
          action: "הכנת נתוני בדיקה מקומיים לדפדפן",
          status: "confirmed",
          durationMs: Math.max(0, now().getTime() - startedAt),
          confirmation: "נוצרו תיק ופרטי מפגש זמניים לתצוגה ולייצוא",
        });
        clientBrowserSteps += 1;
      }
      const clientResult = await runClientWorkspaceQaFlows({
        session,
        driver: drivers.client,
        fixtures: typeof fixtures.client === "function"
          ? fixtures.client(dependencies ?? { childId: "fixture-child", preparationId: "fixture-preparation" })
          : fixtures.client,
      });
      clientBrowserSteps += clientResult.recordedSteps;
      if (drivers.ui) {
        clientBrowserSteps += (await runBrowserUiQaFlows({
          session,
          ui: drivers.ui,
          driver: drivers.private,
          fixtures: fixtures.private,
        })).recordedSteps;
      }
      fileFlows += clientResult.verifiedFileFlows;
      browserSkipped = clientResult.browserSkipped;
    } else {
      browserSkipped = true;
    }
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
      await runtime?.close?.();
    } catch {
      errors.push("סגירת דפדפן QA נכשלה");
      session.recorder.record({
        module: "מתזמר סוכן QA",
        action: "סגירת דפדפן זמני",
        status: "failed",
        durationMs: 0,
        confirmation: "ניסיון סגירה הושלם לפני ניקוי משאבי הבדיקה",
        error: "סגירת דפדפן QA נכשלה",
      });
    }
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
  if (input.liveEmail && summary.cleanup.status !== "confirmed") {
    errors.push("דוח הסיכום לא נשלח כי ניקוי המשאבים לא אומת");
  } else if (!input.noEmail) {
    try {
      const sender = input.sendSummary ?? sendQaAgentSummaryEmail;
      const sent = input.liveEmail
        ? await sendWithLiveEmailEnabled(sender, summary)
        : await sender(summary);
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
    || errors.length > 0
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
    cleanup: {
      status: result.summary.cleanup.status,
      storage: result.summary.cleanup.storage,
      database: result.summary.cleanup.database,
      auth: result.summary.cleanup.auth,
      errors: result.summary.cleanup.errors.map(redact),
    },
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
