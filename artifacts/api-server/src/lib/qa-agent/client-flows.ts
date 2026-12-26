import type { QaAgentSession } from "./session";
import type { QaRunJournal } from "./types";
import { verifyCsvText } from "./file-inspector";

export type QaClientFlowDriver = {
  /** Browser work is injected so unit tests never launch Chromium or contact services. */
  reloadAuthenticatedPage(input: {
    url: string;
    userId: string;
    accessToken: string;
    refreshToken: string;
  }): Promise<{ sessionUserId: string; consoleErrors: string[]; failedRequests: number[] }>;
  inspectPrintHtml(input: {
    url: string;
    expectedText: string;
    expectedChildName: string;
  }): Promise<{ html: string; text: string; direction: string; consoleErrors: string[]; failedRequests: number[] }>;
  exportCsv(input: {
    url: string;
    buttonName: string;
  }): Promise<{ text: string; fileName: string; contentType: string }>;
};

export type QaClientFlowFixtures = {
  appUrl: string;
  printPath: string;
  printExpectedText: string;
  childName: string;
  csvPath: string;
  csvButtonName?: string;
  csvExpectedHeaders: string[];
};

export type QaClientFlowResult = {
  recordedSteps: number;
  verifiedFileFlows: number;
  browserSkipped: boolean;
  journal: QaRunJournal;
};

function requireLocalHttpUrl(value: string, label: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${label}: נדרשת כתובת HTTP מקומית תקינה`);
  }
  if (parsed.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(parsed.hostname)) {
    throw new Error(`${label}: הבדיקה הוגבלה לשרת מקומי`);
  }
  return parsed;
}

function assertHealthyPage(input: {
  consoleErrors: string[];
  failedRequests: number[];
}, label: string): void {
  if (input.consoleErrors.length) throw new Error(`${label}: נמצאו שגיאות דפדפן`);
  if (input.failedRequests.some((status) => status >= 500)) {
    throw new Error(`${label}: נמצאה תגובת שרת 5xx`);
  }
}

function assertPrintHtml(input: {
  html: string;
  text: string;
  direction: string;
  consoleErrors: string[];
  failedRequests: number[];
}, fixtures: QaClientFlowFixtures): void {
  assertHealthyPage(input, "תצוגת הדפסה");
  if (!input.html.trim() || !input.text.trim()) throw new Error("תצוגת ההדפסה ריקה");
  if (input.direction !== "rtl" || !/[\u0590-\u05ff]/u.test(input.text)) {
    throw new Error("תצוגת ההדפסה אינה עברית ובכיווניות RTL");
  }
  if (!input.text.includes(fixtures.printExpectedText) || !input.text.includes(fixtures.childName)) {
    throw new Error("תצוגת ההדפסה אינה כוללת את תוכן הילד והתוכנית המצופים");
  }
  if (/undefined|\[object Object\]|__INTERNAL_METADATA__/iu.test(input.html)) {
    throw new Error("תצוגת ההדפסה כוללת ערך חסר או מטא-נתונים פנימיים");
  }
}

/**
 * Verifies session persistence, an HTML print view, and a downloaded CSV
 * through a browser driver. The driver is intentionally not implemented here.
 */
export async function runClientWorkspaceQaFlows(input: {
  session: QaAgentSession;
  driver?: QaClientFlowDriver;
  fixtures: QaClientFlowFixtures;
}): Promise<QaClientFlowResult> {
  const { session, driver, fixtures } = input;
  const firstAction = session.journal.actions.length;
  if (!driver) {
    session.recorder.record({
      module: "בדיקות דפדפן, הדפסה ו-CSV",
      action: "בדיקת דפדפן דולגה לפי הגדרה",
      status: "confirmed",
      durationMs: 0,
      confirmation: "הבדיקה לא רצה; יש להפעיל Chromium כדי לבדוק תצוגה וייצוא בפועל",
    });
    return {
      recordedSteps: 0,
      verifiedFileFlows: 0,
      browserSkipped: true,
      journal: session.journal,
    };
  }
  const therapist = session.therapist;
  if (!therapist?.accessToken || !therapist.refreshToken) {
    throw new Error("נדרשים אסימוני משתמש QA זמני לטעינה מחדש בדפדפן");
  }

  const appUrl = requireLocalHttpUrl(fixtures.appUrl, "כתובת האפליקציה").toString().replace(/\/$/u, "");
  const printUrl = new URL(fixtures.printPath, `${appUrl}/`).toString();
  const csvUrl = new URL(fixtures.csvPath, `${appUrl}/`).toString();

  await session.recorder.run({
    module: "בדיקות דפדפן, הדפסה ו-CSV",
    action: "כניסה ורענון סשן בדפדפן",
    confirmation: () => "המשתמש נשאר מחובר לאחר רענון ולא נמצאו שגיאות דפדפן או תגובות 5xx",
  }, async () => {
    const result = await driver.reloadAuthenticatedPage({
      url: appUrl,
      userId: therapist.userId,
      accessToken: therapist.accessToken,
      refreshToken: therapist.refreshToken,
    });
    assertHealthyPage(result, "טעינת דף המטפל/ת");
    if (result.sessionUserId !== therapist.userId) {
      throw new Error("הסשן לא נשמר לאחר רענון הדף");
    }
    return result;
  });

  await session.recorder.run({
    module: "בדיקות דפדפן, הדפסה ו-CSV",
    action: "בדיקת HTML להדפסה",
    confirmation: () => "נמצאו תוכן עברי, כיווניות RTL, שם הילד ותוכן התוכנית",
    fileVerified: () => true,
  }, async () => {
    const result = await driver.inspectPrintHtml({
      url: printUrl,
      expectedText: fixtures.printExpectedText,
      expectedChildName: fixtures.childName,
    });
    assertPrintHtml(result, fixtures);
    return result;
  });

  await session.recorder.run({
    module: "בדיקות דפדפן, הדפסה ו-CSV",
    action: "ייצוא CSV ממסך ניהול",
    confirmation: () => "הקובץ שהורד כלל כותרות ושורות תקינות ללא ערכים חסרים",
    fileVerified: () => true,
  }, async () => {
    const result = await driver.exportCsv({
      url: csvUrl,
      buttonName: fixtures.csvButtonName ?? "ייצוא CSV",
    });
    if (!result.contentType.toLowerCase().includes("text/csv")) {
      throw new Error("ייצוא מסך הניהול לא החזיר קובץ CSV");
    }
    if (!result.fileName.toLowerCase().endsWith(".csv")) {
      throw new Error("שם קובץ הייצוא אינו מסתיים ב-csv");
    }
    verifyCsvText(result.text, fixtures.csvExpectedHeaders);
    return result;
  });

  const actions = session.journal.actions.slice(firstAction);
  return {
    recordedSteps: actions.length,
    verifiedFileFlows: actions.filter((action) => action.fileVerified).length,
    browserSkipped: false,
    journal: session.journal,
  };
}
