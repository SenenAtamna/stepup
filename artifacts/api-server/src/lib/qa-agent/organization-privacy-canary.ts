import { buildOrganizationReportPrompt } from "../organization-report-prompt";
import {
  ID_TOKEN,
  PATIENT_NAME_TOKEN,
  PHONE_TOKEN,
  redactText,
} from "../../routes/smart-content/redaction";
import type { QaRunRecorder } from "./recorder";

type JsonRecord = Record<string, unknown>;

export const QA_DIAGNOSIS_CANARY = "QA_CANARY_DIAGNOSIS_901";
export const QA_MEDICAL_CANARY = "QA_CANARY_MEDICAL_COND_902";
const SYNTHETIC_NAME = "ילדקנרית בדיקה";
const SYNTHETIC_ID = "123456782";
const SYNTHETIC_PHONE = "050-000-0000";
const REPORT_TYPES = ["summary", "parent_snapshot"] as const;

function containsCanary(value: unknown): boolean {
  const text = JSON.stringify(value ?? null);
  return text.includes(QA_DIAGNOSIS_CANARY) || text.includes(QA_MEDICAL_CANARY);
}

/**
 * Plants diagnosis canaries in a stored kindergarten profile and checks every
 * place they must not (or must) appear. Never calls the AI provider. The
 * original profile content is restored even when a check fails.
 */
export async function runKindergartenPrivacyCanary(input: {
  recorder: QaRunRecorder;
  module: string;
  readContent(): Promise<JsonRecord>;
  writeContent(content: JsonRecord): Promise<void>;
  loadTeacherWorkspace(): Promise<unknown>;
  /** Runs the live report route as the teacher and returns the generated report. */
  generateTeacherReport(): Promise<unknown>;
}): Promise<void> {
  const { recorder, module } = input;
  const original = await input.readContent();
  let seeded: JsonRecord = {};
  const prompt = (type: typeof REPORT_TYPES[number], profession: string) =>
    Object.values(buildOrganizationReportPrompt(type, {
      child: { name: SYNTHETIC_NAME, profession },
      clinicalProfile: seeded,
    }, 1)).join("\n");

  try {
    await recorder.run({
      module,
      action: "קנרית פרטיות: תיק הגננת ללא ערכי אבחנה",
      confirmation: () => "ערכי האבחנה והמצב הרפואי שנשתלו לא הוחזרו לגננת",
    }, async () => {
      await input.writeContent({
        ...original,
        diagnosis: QA_DIAGNOSIS_CANARY,
        diagnosisStatus: QA_DIAGNOSIS_CANARY,
        medical_condition: QA_MEDICAL_CANARY,
        background: `${SYNTHETIC_NAME}, ת.ז ${SYNTHETIC_ID}, טלפון ${SYNTHETIC_PHONE}`,
      });
      seeded = await input.readContent();
      if (!containsCanary(seeded)) throw new Error("ערכי הקנרית לא נשמרו, ולכן הבדיקה אינה תקפה");
      if (containsCanary(await input.loadTeacherWorkspace())) {
        throw new Error("תיק הילד שהוחזר לגננת כלל ערך אבחנה או מצב רפואי");
      }
    });

    await recorder.run({
      module,
      action: "קנרית פרטיות: סיכום טיפול ועדכון להורים לגננת",
      confirmation: () => "הנתיב אישר את הגננת, הדוח נוצר, וערכי הקנרית לא נכללו בהקשר ל-AI או בדוח",
    }, async () => {
      if (containsCanary(await input.generateTeacherReport())) {
        throw new Error("הדוח שנוצר לגננת כלל ערך אבחנה או מצב רפואי");
      }
      for (const type of REPORT_TYPES) {
        for (const profession of ["גננת", "kindergarten_teacher"]) {
          if (containsCanary(prompt(type, profession))) {
            throw new Error(`ערך אבחנה דלף להרכבת ${type} עבור גננת`);
          }
        }
      }
    });

    await recorder.run({
      module,
      action: "קנרית פרטיות: הקשר קליני מורשה והסרת מזהים",
      confirmation: () => "מטפל/ת קליני/ת מקבל/ת את הקשר האבחנה, ושם, ת.ז וטלפון מוחלפים לפני שליחה",
    }, async () => {
      for (const type of REPORT_TYPES) {
        const clinical = prompt(type, "ריפוי בעיסוק");
        if (!clinical.includes(QA_DIAGNOSIS_CANARY) || !clinical.includes(QA_MEDICAL_CANARY)) {
          throw new Error("הקשר האבחנה הוסר ממטפל/ת קליני/ת");
        }
        const redacted = redactText(clinical, { patientName: SYNTHETIC_NAME });
        if ([SYNTHETIC_NAME, SYNTHETIC_ID, SYNTHETIC_PHONE].some((value) => redacted.includes(value))) {
          throw new Error("מזהה סינתטי נשאר בבקשה לאחר ההסרה");
        }
        if (![PATIENT_NAME_TOKEN, ID_TOKEN, PHONE_TOKEN].every((token) => redacted.includes(token))) {
          throw new Error("חסר אסימון החלפה למזהה סינתטי");
        }
      }
    });
  } finally {
    await input.writeContent(original);
  }
}
