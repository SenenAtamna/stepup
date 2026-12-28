import { getProfileQuestionnaire } from "../../routes/smart-content/library";
import type { QaPrivateFlowDriver, QaPrivateFlowFixtures } from "./private-flows";
import { QA_ZERO_TOKEN_AGE } from "./questionnaire-gate-flows";
import type { QaAgentSession } from "./session";

export type QaRect = { top: number; right: number; bottom: number; left: number; width: number; height: number };

export type QaToastGeometry = {
  viewportWidth: number;
  viewportHeight: number;
  direction: string;
  lineCount: number;
  toast: QaRect;
  closeButton: QaRect;
  icon: QaRect;
};

export type QaDialogInput = {
  childId: string;
  /** Typed into the age field when the dialog opens without one. */
  ageToEnter?: number;
  /** A questionId pins the only question to answer; otherwise the first visible one. */
  domains: Array<{ id: string; questionId?: string; answer: boolean }>;
  summaries?: { background: string; strengths: string; adaptations: string };
};

export type QaDialogResult = {
  initialAge: string;
  ageMessage: string;
  ageEditable: boolean;
  blockedWithoutAge: boolean;
  domainMarks: Record<string, boolean>;
  saveEnabled: boolean;
  /** The server's answer to the request the dialog itself sent, if it sent one. */
  gate: { status: number; body: Record<string, unknown> } | null;
};

/** Browser work is injected so unit tests never launch Chromium or contact services. */
export type QaUiBrowserDriver = {
  measureToastGeometry(): Promise<QaToastGeometry>;
  driveEditChildDialog(input: QaDialogInput): Promise<QaDialogResult>;
};

const MODULE = "בדיקות דפדפן: נייד ושאלון";
const SPECIAL_EDUCATION_DOMAINS = [
  "emotional_regulation",
  "learning_academic_participation",
  "behavior_independence",
  "sensory_processing",
];
const SUMMARIES = {
  background: "רקע תפקודי לבדיקה",
  strengths: "חוזקה לבדיקה",
  adaptations: "התאמה לבדיקה",
};

const round = (value: number) => Math.round(value * 10) / 10;
const describeRect = (rect: QaRect) =>
  `${round(rect.width)}x${round(rect.height)} @ x=${round(rect.left)}, y=${round(rect.top)}`;

export function assertToastGeometry(geometry: QaToastGeometry): void {
  const { toast, closeButton, icon } = geometry;
  const measured = `toast ${describeRect(toast)}; close ${describeRect(closeButton)}; icon ${describeRect(icon)}`;
  const fail = (problem: string) => {
    throw new Error(`${problem} (${measured})`);
  };
  if (geometry.direction !== "rtl" || geometry.viewportWidth !== 390) fail("התצוגה אינה נייד RTL ברוחב 390");
  if (geometry.lineCount < 2) fail("ההתראה אינה מרובת שורות");
  if (closeButton.width < 43 || closeButton.height < 43) fail("שטח המגע של כפתור הסגירה קטן מדי");
  if (
    closeButton.top < toast.top - 1
    || closeButton.right > toast.right + 1
    || closeButton.bottom > toast.bottom + 1
    || closeButton.left < toast.left - 1
  ) fail("כפתור הסגירה חורג מגבולות ההתראה");
  if (icon.width <= 0 || icon.height <= 0) fail("סמל ההתראה לא נמצא");
  if (
    closeButton.left < icon.right && closeButton.right > icon.left
    && closeButton.top < icon.bottom && closeButton.bottom > icon.top
  ) fail("כפתור הסגירה חופף לסמל ההתראה");
}

function assertAccepted(result: QaDialogResult, domainIds: readonly string[]): void {
  const unmarked = domainIds.filter((id) => result.domainMarks[id] !== true);
  if (unmarked.length) throw new Error(`המסך לא סימן כהושלם: ${unmarked.join(", ")}`);
  if (!result.saveEnabled || !result.gate) throw new Error("המסך לא שלח את הפרופיל להמלצות");
  if (result.gate.status !== 200 || result.gate.body.reason !== "insufficient_bank") {
    throw new Error(
      `המסך סימן הושלם אך השרת השיב HTTP ${result.gate.status} (${String(result.gate.body.code ?? result.gate.body.reason ?? "")})`,
    );
  }
}

/**
 * Mobile toast geometry plus UI-to-server agreement in the real edit dialog.
 * Age 99 has no goal bank, so no request reaches the AI provider.
 */
export async function runBrowserUiQaFlows(input: {
  session: QaAgentSession;
  ui: QaUiBrowserDriver;
  driver: QaPrivateFlowDriver;
  fixtures: QaPrivateFlowFixtures;
}): Promise<{ recordedSteps: number }> {
  const { session, ui, driver, fixtures } = input;
  const firstAction = session.journal.actions.length;
  const run = session.recorder.run.bind(session.recorder);

  const request = async (path: string, body: unknown) => {
    const response = await driver.request({ method: "POST", path, authenticated: true, body });
    return { status: response.status, body: (response.json ?? {}) as Record<string, unknown> };
  };
  const setProfession = async (profession: unknown) => {
    const { status } = await request("/api/profile", { ...fixtures.therapistProfile, profession });
    if (status !== 200) throw new Error(`עדכון המקצוע נכשל: HTTP ${status}`);
  };
  const createChild = async (columns: Record<string, unknown>) => {
    const { status, body } = await request("/api/children", fixtures.child);
    const id = (body.child as { id?: unknown } | undefined)?.id;
    if (typeof id !== "string" || !id) throw new Error(`יצירת תיק בדיקה נכשלה: HTTP ${status}`);
    await session.recordChild(id);
    await driver.seedChildColumns(id, columns);
    return id;
  };

  await run({
    module: MODULE,
    action: "התראת שגיאה בנייד בעברית: כפתור הסגירה בתוך ההתראה וללא חפיפה",
    confirmation: (g) =>
      `390x844 RTL: התראה ${describeRect(g.toast)}; סגירה ${describeRect(g.closeButton)}; סמל ${describeRect(g.icon)}`,
  }, async () => {
    const geometry = await ui.measureToastGeometry();
    assertToastGeometry(geometry);
    return geometry;
  });

  try {
    await run({
      module: MODULE,
      action: "חינוך מיוחד בדפדפן: סימון הושלם בארבעה תחומים מתקבל בשרת",
      confirmation: () => "ארבעת התחומים סומנו ✓ והשרת קיבל את הנתונים ששמר המסך",
    }, async () => {
      await setProfession("חינוך מיוחד");
      const childId = await createChild({ age: QA_ZERO_TOKEN_AGE });
      assertAccepted(await ui.driveEditChildDialog({
        childId,
        domains: SPECIAL_EDUCATION_DOMAINS.map((id) => ({ id, answer: true })),
      }), SPECIAL_EDUCATION_DOMAINS);
    });

    await run({
      module: MODULE,
      action: "תפקוד מוטורי ממוטוריקה עדינה בלבד: סימון במסך מתקבל בשרת",
      confirmation: () => "מענה יחיד במוטוריקה עדינה סומן ✓ והתקבל בשרת",
    }, async () => {
      const profession = "ריפוי בעיסוק";
      await setProfession(profession);
      const question = getProfileQuestionnaire(profession).categories
        .find((domain) => domain.id === "motor_function")
        ?.questions.find((item) => item.storageKey === "motor_fine");
      if (!question) throw new Error("לא נמצאה שאלת מוטוריקה עדינה");
      const childId = await createChild({ age: QA_ZERO_TOKEN_AGE });
      assertAccepted(await ui.driveEditChildDialog({
        childId,
        domains: [{ id: "motor_function", questionId: question.id, answer: true }],
      }), ["motor_function"]);
    });

    await run({
      module: MODULE,
      action: "שדות סיכום בלבד אינם מסמנים תחומים כהושלמו",
      confirmation: () => "אף תחום לא סומן, השליחה נחסמה במסך והשרת החזיר את ארבעת התחומים החסרים",
    }, async () => {
      await setProfession("חינוך מיוחד");
      const childId = await createChild({ age: QA_ZERO_TOKEN_AGE });
      const result = await ui.driveEditChildDialog({
        childId,
        domains: SPECIAL_EDUCATION_DOMAINS.map((id) => ({ id, answer: false })),
        summaries: SUMMARIES,
      });
      if (Object.values(result.domainMarks).some(Boolean) || result.saveEnabled || result.gate) {
        throw new Error("שדות הסיכום סימנו תחום כהושלם או אפשרו שליחה");
      }
      await driver.seedChildColumns(childId, {
        ...SUMMARIES,
        sensory_notes: `[stepup:selected-domains:v1] ${SPECIAL_EDUCATION_DOMAINS.join(",")}`,
      });
      const { status, body } = await request("/api/goal-recommendations", { childId });
      if (
        status !== 400
        || body.missingAge !== false
        || JSON.stringify(body.missingDomainIds) !== JSON.stringify(SPECIAL_EDUCATION_DOMAINS)
      ) throw new Error(`השרת לא החזיר את התחומים החסרים: HTTP ${status}`);
    });

    await run({
      module: MODULE,
      action: "גיל חסר בעריכת תיק: הודעה ייעודית והזנת הגיל במקום",
      confirmation: () => "שדה ריק נשאר ריק, הוצגה הודעת גיל, והגיל שהוזן נשמר",
    }, async () => {
      await setProfession("חינוך מיוחד");
      const childId = await createChild({ age: null });
      const domainId = SPECIAL_EDUCATION_DOMAINS[0];
      const result = await ui.driveEditChildDialog({
        childId,
        ageToEnter: QA_ZERO_TOKEN_AGE,
        domains: [{ id: domainId, answer: true }],
      });
      if (result.initialAge !== "") throw new Error(`שדה גיל ריק הוצג כ-${result.initialAge}`);
      if (!result.ageMessage.includes("חסר גיל תקין") || !result.blockedWithoutAge) {
        throw new Error("לא הוצגה הודעת גיל חסר או שאפשר היה להתקדם בלי גיל");
      }
      if (!result.ageEditable) throw new Error("שדה הגיל נעול לקריאה בלבד");
      assertAccepted(result, [domainId]);
      if ((await driver.readChild(childId))?.age !== QA_ZERO_TOKEN_AGE) {
        throw new Error("הגיל שהוזן לא נשמר בתיק");
      }
    });
  } finally {
    await setProfession(fixtures.therapistProfile.profession);
  }

  return { recordedSteps: session.journal.actions.length - firstAction };
}
