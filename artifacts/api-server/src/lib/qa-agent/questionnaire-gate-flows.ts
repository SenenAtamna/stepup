import { filterChildProfileToSelectedDomains } from "../clinical-domain-selection";
import { buildGoalRecommendationsPrompt } from "../../routes/smart-content/engine";
import { getProfileQuestionnaire } from "../../routes/smart-content/library";
import type { QaPrivateFlowDriver, QaPrivateFlowFixtures } from "./private-flows";
import type { QaAgentSession } from "./session";

type JsonRecord = Record<string, unknown>;

/**
 * No goal bank covers this age, so a request that passes the profile gate
 * returns "insufficient_bank" without calling the AI.
 */
export const QA_ZERO_TOKEN_AGE = 99;

const MODULE = "שער ההמלצות ושאלונים";
const STORAGE_KEYS = ["sensory", "motor_gross", "motor_fine", "social", "cognitive", "adl"] as const;
const STALE_DOMAIN_IDS = ["kindergarten_routines", "qa_legacy_domain"];
const SPECIAL_EDUCATION_DOMAINS = [
  "emotional_regulation",
  "learning_academic_participation",
  "behavior_independence",
  "sensory_processing",
];

type QaAnswer = { storageKey: string; questionId: string; option: string };

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function questionnaireColumns(selectedDomainIds: readonly string[], answers: readonly QaAnswer[]): JsonRecord {
  const columns: JsonRecord = {};
  for (const key of STORAGE_KEYS) {
    columns[`${key}_status`] = answers
      .filter((answer) => answer.storageKey === key)
      .map((answer) => `[question:${answer.questionId}] ${answer.option}`)
      .join("\n") || null;
    columns[`${key}_notes`] = null;
  }
  columns.sensory_notes = `[stepup:selected-domains:v1] ${selectedDomainIds.join(",")}`;
  return columns;
}

function answerFor(
  profession: string,
  domainId: string,
  options: { storageKey?: string; questionId?: string; optionIndex?: number } = {},
): QaAnswer {
  const question = getProfileQuestionnaire(profession).categories
    .find((domain) => domain.id === domainId)
    ?.questions.find((item) =>
      (!options.storageKey || item.storageKey === options.storageKey)
      && (!options.questionId || item.id === options.questionId));
  const option = question?.options[options.optionIndex ?? 0];
  if (!question || !option) throw new Error(`לא נמצאה שאלת בדיקה בתחום ${domainId}`);
  return { storageKey: question.storageKey, questionId: question.id, option };
}

/**
 * Block-and-recovery, profession alias and sub-domain checks on one temporary
 * child. Every recommendation call stops before the AI provider.
 */
export async function runQuestionnaireGateQaFlows(input: {
  session: QaAgentSession;
  driver: QaPrivateFlowDriver;
  fixtures: QaPrivateFlowFixtures;
}): Promise<void> {
  const { session, driver, fixtures } = input;
  const run = session.recorder.run.bind(session.recorder);
  let childId = "";

  const request = (method: "POST" | "PATCH", path: string, body: unknown) =>
    driver.request({ method, path, authenticated: true, body });
  const setProfession = async (profession: unknown) => {
    const response = await request("POST", "/api/profile", { ...fixtures.therapistProfile, profession });
    if (response.status !== 200) throw new Error(`עדכון המקצוע נכשל: HTTP ${response.status}`);
  };
  const recommend = async () => {
    const response = await request("POST", "/api/goal-recommendations", { childId });
    return { status: response.status, body: asRecord(response.json) };
  };
  const expectPassedWithoutAi = async (label: string) => {
    const { status, body } = await recommend();
    if (status !== 200 || body.reason !== "insufficient_bank") {
      throw new Error(`${label}: ציפינו למעבר שער ללא קריאת AI, התקבל HTTP ${status} (${String(body.reason ?? body.code ?? "")})`);
    }
  };
  const expectBlocked = async (label: string) => {
    const { status, body } = await recommend();
    if (status !== 400 || body.code !== "selected_profile_domains_incomplete") {
      throw new Error(`${label}: ציפינו לחסימה, התקבל HTTP ${status}`);
    }
    return body;
  };

  await run({
    module: MODULE,
    action: "חסימה בגיל חסר ושחרור לאחר תיקון הגיל",
    confirmation: () => "הבקשה נחסמה עם missingAge, הגיל תוקן בתיק קיים והחסימה בגלל גיל הוסרה",
  }, async () => {
    const created = await request("POST", "/api/children", fixtures.child);
    const id = asRecord(asRecord(created.json).child).id;
    if (typeof id !== "string" || !id) throw new Error(`יצירת תיק בדיקה נכשלה: HTTP ${created.status}`);
    childId = id;
    await session.recordChild(childId);
    await driver.seedChildColumns(childId, { age: null });
    if ((await expectBlocked("גיל חסר")).missingAge !== true) {
      throw new Error("החסימה לא ציינה missingAge: true");
    }
    const update = await request("PATCH", `/api/children/${childId}`, {
      name: fixtures.child.name,
      gender: fixtures.child.gender,
      age: QA_ZERO_TOKEN_AGE,
    });
    if (update.status !== 200) throw new Error(`תיקון הגיל נכשל: HTTP ${update.status}`);
    if ((await expectBlocked("לאחר תיקון הגיל")).missingAge !== false) {
      throw new Error("החסימה בגלל גיל חסר לא הוסרה");
    }
  });

  try {
    await run({
      module: MODULE,
      action: "חינוך מיוחד: ניקוי תחומים ישנים וקבלת ארבעה תחומים",
      confirmation: () => "תחומים ממקצוע אחר נוקו, נעשה שימוש בשאלון הייעודי וארבעת התחומים התקבלו",
    }, async () => {
      await setProfession("חינוך מיוחד");
      const selected = [...STALE_DOMAIN_IDS, ...SPECIAL_EDUCATION_DOMAINS];
      const answers = SPECIAL_EDUCATION_DOMAINS.map((domainId) => answerFor("חינוך מיוחד", domainId));
      await driver.seedChildColumns(childId, questionnaireColumns(selected, answers.slice(0, -1)));
      const missing = (await expectBlocked("תחום אחד ללא מענה")).missingDomainIds;
      if (JSON.stringify(missing) !== JSON.stringify(SPECIAL_EDUCATION_DOMAINS.slice(-1))) {
        throw new Error("התחומים הישנים לא נוקו או שהשאלון הייעודי לא זוהה");
      }
      await driver.seedChildColumns(childId, questionnaireColumns(selected, answers));
      await expectPassedWithoutAi("חינוך מיוחד");
    });

    await run({
      module: MODULE,
      action: "זיהוי שמות המקצוע קלינאות תקשורת וניתוח התנהגות",
      confirmation: () => "שני שמות המקצוע מופו לשאלון הייעודי ללא קריאת AI",
    }, async () => {
      for (const [profession, domainId] of [
        ["קלינאות תקשורת", "communication_language"],
        ["ניתוח התנהגות", "behavior_independence"],
      ] as const) {
        await setProfession(profession);
        await driver.seedChildColumns(childId, questionnaireColumns(
          [...STALE_DOMAIN_IDS, domainId],
          [answerFor(profession, domainId)],
        ));
        await expectPassedWithoutAi(profession);
      }
    });

    await run({
      module: MODULE,
      action: "מוטוריקה עדינה והשפעת אבחנה חופשית בתפקוד מוטורי",
      confirmation: () => "תפקוד מוטורי הושלם, ושתי התשובות נכללו בהקשר הקליני שהוכן ל-AI",
    }, async () => {
      const profession = "ריפוי בעיסוק";
      const domainId = "motor_function";
      await setProfession(profession);
      const fine = answerFor(profession, domainId, { storageKey: "motor_fine", optionIndex: 1 });
      await driver.seedChildColumns(childId, questionnaireColumns([domainId], [fine]));
      await expectPassedWithoutAi("מענה במוטוריקה עדינה בלבד");
      const impact = answerFor(profession, domainId, {
        questionId: `${domainId}_custom_dx_impact`,
        optionIndex: 2,
      });
      await driver.seedChildColumns(childId, {
        ...questionnaireColumns([domainId], [fine, impact]),
        diagnosis: "אבחנה רשמית: אבחנה חופשית לבדיקה",
      });
      await expectPassedWithoutAi("מוטוריקה עדינה והשפעת האבחנה");
      const child = await driver.readChild(childId);
      if (!child) throw new Error("תיק הבדיקה לא נטען");
      const scoped = filterChildProfileToSelectedDomains(child, profession, [domainId]);
      const prompt = buildGoalRecommendationsPrompt(
        scoped as unknown as Parameters<typeof buildGoalRecommendationsPrompt>[0],
        profession,
        [],
        undefined,
        [domainId],
      );
      if (!prompt.includes(fine.option) || !prompt.includes(impact.option)) {
        throw new Error("תשובת המוטוריקה העדינה או השפעת האבחנה חסרות בהקשר ל-AI");
      }
    });
  } finally {
    await setProfession(fixtures.therapistProfile.profession);
  }
}
