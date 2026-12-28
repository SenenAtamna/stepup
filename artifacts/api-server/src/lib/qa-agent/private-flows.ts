import { createHash } from "node:crypto";
import type { QaAgentSession } from "./session";
import { verifyDocxBuffer, verifyCsvText } from "./file-inspector";
import type { QaRunJournal } from "./types";
import { runQuestionnaireGateQaFlows } from "./questionnaire-gate-flows";

type QaHttpMethod = "GET" | "POST" | "PATCH" | "PUT";
type JsonRecord = Record<string, unknown>;

export type QaPrivateApiResponse = {
  status: number;
  headers?: Record<string, string | undefined>;
  json?: unknown;
  bytes?: Buffer;
};

export type QaPrivateFlowDriver = {
  /** Must be a deterministic test harness; this module never creates a live fetch client. */
  mode: "deterministic";
  request(input: {
    method: QaHttpMethod;
    path: string;
    authenticated: boolean;
    body?: unknown;
  }): Promise<QaPrivateApiResponse>;
  downloadSignedUrl(url: string): Promise<QaPrivateApiResponse>;
  uploadPrivateObject(input: {
    bucket: "child-documents";
    path: string;
    bytes: Buffer;
    contentType: string;
  }): Promise<void>;
  downloadPrivateObject(input: {
    bucket: "child-documents";
    path: string;
  }): Promise<Buffer>;
  insertChildFile(input: {
    childId: string;
    fileName: string;
    fileType: string;
    storagePath: string;
  }): Promise<{ id: string }>;
  readProfile(userId: string): Promise<JsonRecord | null>;
  saveClinicalChildProfile(childId: string, profile: JsonRecord): Promise<void>;
  readChild(childId: string): Promise<JsonRecord | null>;
  /** Writes raw columns on a journaled QA child, to set up states the API cannot create. */
  seedChildColumns(childId: string, columns: JsonRecord): Promise<void>;
  saveApprovedGoals(childId: string, goals: JsonRecord[]): Promise<void>;
  readApprovedGoals(childId: string): Promise<JsonRecord[]>;
  createIepReport(childId: string): Promise<{ id: string }>;
  saveSessionNote(input: { childId: string; content: unknown }): Promise<{ id: string }>;
  readSessionNote(sessionId: string): Promise<JsonRecord | null>;
  createSessionPreparation(input: JsonRecord): Promise<{ id: string }>;
  readSessionPreparation(preparationId: string): Promise<JsonRecord | null>;
  readAnnualPlan(childId: string): Promise<JsonRecord | null>;
};

export type QaPrivateFlowFixtures = {
  therapistProfile: JsonRecord;
  child: { name: string; age: number; gender: string };
  childEdit: { name: string; age: number; gender: string };
  incompleteClinicalProfile: JsonRecord;
  completeClinicalProfile: JsonRecord & {
    diagnosis: string;
    diagnosisStatus: string;
    selectedDomainIds: string[];
    questionnaireAnswers: JsonRecord;
  };
  goalsRequest: JsonRecord;
  sessionContentRequest: JsonRecord;
  sessionNote: JsonRecord;
  sessionPreparation: JsonRecord;
  annualPlanRequest: JsonRecord;
  annualPlanEdit: JsonRecord;
  visualWorksheetRequest: JsonRecord;
  adaptiveCycleRequest: JsonRecord;
  adaptivePrepareNextRequest: JsonRecord;
  adaptiveRecordRequest: JsonRecord;
  adaptiveAdaptationRequest: JsonRecord;
  upload: { fileName: string; contentType: string; bytes: Buffer };
  expectedHebrewByFile: {
    childReport: string;
    annualPlan: string;
    sessionPreparation: string;
    visualWorksheet: string;
    adaptiveCycle: string;
  };
};

export type QaPrivateFlowResult = {
  childId: string;
  preparationId: string;
  recordedSteps: number;
  verifiedFileFlows: number;
  journal: QaRunJournal;
};

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : {};
}

function nestedRecord(value: unknown, key: string): JsonRecord {
  return asRecord(asRecord(value)[key]);
}

function stringField(value: unknown, key: string): string | null {
  const field = asRecord(value)[key];
  return typeof field === "string" && field.trim() ? field.trim() : null;
}

function requireSuccessful(response: QaPrivateApiResponse, action: string): QaPrivateApiResponse {
  if (response.status < 200 || response.status >= 300) {
    const error = stringField(response.json, "error") ?? "";
    const category = error.includes("מיקוד יחיד ומאומת")
      ? "missing_single_goal_focus"
      : error.includes("דפי עבודה מותאמים למקצוע")
        ? "profession_unavailable"
        : error.includes("לא נשתמש בתבנית של מקצוע אחר")
          ? "template_profession_mismatch"
          : error.includes("אינה מתאימה לטווח הגיל")
            ? "template_age_mismatch"
            : error.includes("התבנית שנבחרה אינה זמינה")
              ? "template_unavailable"
              : error.includes("מפרט חזותי בטוח")
                ? "visual_spec_rejected"
      : error.includes("גיל תקין")
        ? "missing_child_age"
        : error.includes("המקצוע בתיק")
          ? "profession_unavailable"
          : error.includes("להשלים גיל ולענות")
            ? "clinical_profile_incomplete"
            : undefined;
    throw new Error(`${action}: השרת החזיר HTTP ${response.status}${category ? ` (${category})` : ""}`);
  }
  return response;
}

function requireJson(response: QaPrivateApiResponse, action: string): JsonRecord {
  const value = asRecord(response.json);
  if (!Object.keys(value).length) throw new Error(`${action}: תגובת JSON חסרה`);
  return value;
}

function requireId(value: unknown, key: string, action: string): string {
  const id = stringField(value, key);
  if (!id) throw new Error(`${action}: מזהה רשומה חסר`);
  return id;
}

function requireDocx(response: QaPrivateApiResponse, expectedText: string, action: string): Buffer {
  requireSuccessful(response, action);
  const contentType = Object.entries(response.headers ?? {})
    .find(([key]) => key.toLowerCase() === "content-type")?.[1]?.toLowerCase();
  if (!contentType?.includes("application/vnd.openxmlformats-officedocument.wordprocessingml.document")) {
    throw new Error(`${action}: סוג התוכן אינו DOCX`);
  }
  if (!response.bytes) throw new Error(`${action}: תוכן הקובץ חסר`);
  verifyDocxBuffer(response.bytes, { expectedStrings: [expectedText] });
  return response.bytes;
}

function pathUnderChild(path: string, childId: string): boolean {
  return path.startsWith(`${childId}/`)
    && path.split("/").every((part) => part.length > 0 && part !== "." && part !== "..");
}

function hasUnfilledValue(value: unknown): boolean {
  if (typeof value === "string") return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0 || value.some(hasUnfilledValue);
  if (value && typeof value === "object") {
    return Object.values(value as JsonRecord).some(hasUnfilledValue);
  }
  return value === null || value === undefined;
}

function recommendationsFrom(value: unknown): JsonRecord[] {
  const recommendations = asRecord(value).recommendations;
  return Array.isArray(recommendations)
    ? recommendations.filter((item): item is JsonRecord =>
        Boolean(item) && typeof item === "object" && !Array.isArray(item))
    : [];
}

function verifyHeader(response: QaPrivateApiResponse, name: string, expected: string): void {
  const value = Object.entries(response.headers ?? {})
    .find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];
  if (!value?.toLowerCase().includes(expected.toLowerCase())) {
    throw new Error(`כותרת ${name} אינה כוללת ${expected}`);
  }
}

/**
 * Exercises private therapist and child flows through an injected deterministic
 * HTTP/storage harness. It records IDs and object keys before continuing so the
 * enclosing runQaAgentSession cleanup can remove partial work after failures.
 */
export async function runPrivateWorkspaceQaFlows(input: {
  session: QaAgentSession;
  driver: QaPrivateFlowDriver;
  fixtures: QaPrivateFlowFixtures;
}): Promise<QaPrivateFlowResult> {
  const { session, driver, fixtures } = input;
  if (driver.mode !== "deterministic") {
    throw new Error("בדיקות B2 דורשות מתאם בדיקה דטרמיניסטי; קריאות AI חיות אינן מופעלות כאן");
  }
  const userId = session.therapist?.userId;
  if (!userId || !session.therapist?.accessToken) {
    throw new Error("נדרש מטפל/ת QA זמני/ת מחובר/ת לפני בדיקת התיק הפרטי");
  }
  const initialCount = session.journal.actions.length;
  let verifiedFileFlows = 0;
  let adaptiveCycleId = "";
  let adaptiveStepId = "";
  let adaptiveNextStepId = "";
  const run = session.recorder.run.bind(session.recorder);
  const call = (method: QaHttpMethod, path: string, body?: unknown, authenticated = true) =>
    driver.request({ method, path, authenticated, ...(body === undefined ? {} : { body }) });
  const recordRow = async (table: string, id: string | null) => {
    if (id) await session.recordDatabaseRow(table, id);
  };

  await run({
    module: "חשבון מטפל/ת והגדרת פרופיל",
    action: "חסימת נתיב מוגן ללא התחברות",
    confirmation: (response) => `השרת חסם בקשת אורח ב-HTTP ${response.status}`,
  }, async () => {
    const response = await call("POST", "/api/child-file-url", {}, false);
    if (response.status !== 401 && response.status !== 403) {
      throw new Error(`נתיב הפרופיל ללא התחברות לא נחסם: HTTP ${response.status}`);
    }
    return response;
  });

  await run({
    module: "חשבון מטפל/ת והגדרת פרופיל",
    action: "שמירת מקצוע ופרטי מטפל/ת",
    confirmation: () => "השרת שמר את הפרופיל והקריאה החוזרת ב-RLS החזירה את המקצוע והפרטים",
  }, async () => {
    const response = requireSuccessful(
      await call("POST", "/api/profile", fixtures.therapistProfile),
      "שמירת פרופיל מטפל/ת",
    );
    const returnedProfile = nestedRecord(response.json, "profile");
    const savedProfile = await driver.readProfile(userId);
    if (!savedProfile || savedProfile.profession !== fixtures.therapistProfile.profession) {
      throw new Error("המקצוע לא נשמר או לא נטען מחדש דרך הרשאות המטפל/ת");
    }
    for (const key of ["full_name", "profession", "birth_date"]) {
      if (fixtures.therapistProfile[key] !== undefined
        && savedProfile[key] !== fixtures.therapistProfile[key]
        && returnedProfile[key] !== fixtures.therapistProfile[key]) {
        throw new Error(`פרט הפרופיל ${key} לא אומת לאחר השמירה`);
      }
    }
    return savedProfile;
  });

  const createdChild = await run({
    module: "תיק פרטי, אבחנה ושאלון מותאם",
    action: "יצירת תיק ילד פרטי",
    confirmation: () => "הילד נוצר והמזהה נרשם ביומן הניקוי לפני המשך הבדיקה",
  }, async () => {
    const response = requireSuccessful(await call("POST", "/api/children", fixtures.child), "יצירת תיק ילד");
    const child = nestedRecord(response.json, "child");
    const childId = requireId(child, "id", "יצירת תיק ילד");
    await session.recordChild(childId);
    return childId;
  });
  const childId = createdChild;

  await run({
    module: "תיק פרטי, אבחנה ושאלון מותאם",
    action: "עריכת פרטי ילד וטעינה חוזרת",
    confirmation: () => "פרטי הילד המעודכנים נשמרו ונטענו מחדש",
  }, async () => {
    requireSuccessful(
      await call("PATCH", `/api/children/${childId}`, fixtures.childEdit),
      "עריכת פרטי ילד",
    );
    const child = await driver.readChild(childId);
    if (!child || child.name !== fixtures.childEdit.name || child.age !== fixtures.childEdit.age) {
      throw new Error("פרטי הילד לא נשמרו כפי שנשלחו");
    }
    return child;
  });

  await run({
    module: "תיק פרטי, אבחנה ושאלון מותאם",
    action: "חסימת המלצות ותוכנית בפרופיל חלקי",
    confirmation: () => "המלצות ותוכנית נחסמו; לא נוצרה תוכנית או הורדת DOCX",
  }, async () => {
    await driver.saveClinicalChildProfile(childId, fixtures.incompleteClinicalProfile);
    const recommendations = await call("POST", "/api/goal-recommendations", {
      ...fixtures.goalsRequest,
      childId,
    });
    if (recommendations.status < 400 || recommendations.status >= 500
      || recommendations.status === 401 || recommendations.status === 403 || recommendations.status === 404) {
      throw new Error(`המלצות בפרופיל חלקי לא נחסמו: HTTP ${recommendations.status}`);
    }
    const generation = await call("POST", "/api/annual-work-plans/generate", {
      ...fixtures.annualPlanRequest,
      childId,
    });
    if (generation.status < 400 || generation.status >= 500
      || generation.status === 401 || generation.status === 403 || generation.status === 404) {
      throw new Error(`הפקת תוכנית בפרופיל חלקי לא נחסמה: HTTP ${generation.status}`);
    }
    const docx = await call("GET", `/api/annual-work-plans/private/${childId}/docx`);
    if (docx.status < 400 || docx.bytes) {
      throw new Error("נוצרה או הורדה תוכנית שנתית למרות שהפרופיל חלקי");
    }
    const storedPlan = await driver.readAnnualPlan(childId);
    if (storedPlan) throw new Error("נשמרה תוכנית שנתית בפרופיל חלקי");
    return { recommendations: recommendations.status, generation: generation.status };
  });

  await run({
    module: "תיק פרטי, אבחנה ושאלון מותאם",
    action: "שמירת אבחנה ושאלון מותאם",
    confirmation: () => "האבחנה, תחומי הכיסוי ותשובות השאלון נשמרו ונטענו מחדש",
  }, async () => {
    const profile = fixtures.completeClinicalProfile;
    const answers = profile.questionnaireAnswers;
    const everySelectedDomainAnswered = profile.selectedDomainIds.length > 0
      && profile.selectedDomainIds.every((domainId) =>
        Object.prototype.hasOwnProperty.call(answers, domainId)
        && !hasUnfilledValue(answers[domainId]));
    if (!profile.diagnosis.trim() || !profile.diagnosisStatus.trim()
      || !everySelectedDomainAnswered || hasUnfilledValue(answers)) {
      throw new Error("נתוני בדיקת הפרופיל השלם חסרים אבחנה, תחומים או תשובות");
    }
    await driver.saveClinicalChildProfile(childId, profile);
    const saved = await driver.readChild(childId);
    const expectedDiagnosis = profile.diagnosis === "אפרקציה" ? "אפרקסיה" : profile.diagnosis;
    if (!saved || saved.diagnosis !== expectedDiagnosis
      || saved.diagnosisStatus !== profile.diagnosisStatus
      || JSON.stringify(saved.selectedDomainIds) !== JSON.stringify(profile.selectedDomainIds)
      || JSON.stringify(saved.questionnaireAnswers) !== JSON.stringify(profile.questionnaireAnswers)) {
      throw new Error("נתוני האבחנה או השאלון לא נשמרו במלואם");
    }
    return saved;
  });

  await run({
    module: "תיק פרטי, אבחנה ושאלון מותאם",
    action: "המלצות מטרות ואישור עריכה",
    confirmation: () => "התקבלו 3–6 מטרות, נשמרו מטרות מאושרות והן נטענו מחדש",
  }, async () => {
    const response = requireSuccessful(
      await call("POST", "/api/goal-recommendations", { ...fixtures.goalsRequest, childId }),
      "המלצות מטרות",
    );
    const body = requireJson(response, "המלצות מטרות");
    const recommendations = recommendationsFrom(body);
    if (recommendations.length < 3 || recommendations.length > 6) {
      throw new Error(`מספר ההמלצות מחוץ לטווח 3–6: ${recommendations.length}`);
    }
    const selected = recommendations.slice(0, 3).map((goal, index) => ({
      ...goal,
      id: typeof goal.id === "string" ? goal.id : `qa-approved-goal-${index + 1}`,
      description: `${String(goal.description ?? goal.title ?? "מטרה") } — ניסוח בדיקה מעודכן`,
      approved: true,
    }));
    await driver.saveApprovedGoals(childId, selected);
    const saved = await driver.readApprovedGoals(childId);
    if (saved.length !== selected.length || saved.some((goal) => goal.approved !== true)) {
      throw new Error("בחירת המטרות או אישורן לא נטענו מחדש");
    }
    return saved;
  });

  await run({
    module: "מפגשים, הכנה ודפי עבודה פרטיים",
    action: "יצירת תוכן חכם ותיעוד מפגש",
    confirmation: () => "תוכן המפגש נשמר ונטען מחדש כשהוא מקושר לילד ולמטפל/ת",
  }, async () => {
    const record = await driver.saveSessionNote({
      childId,
      content: { therapistEntry: fixtures.sessionNote },
    });
    await recordRow("sessions", record.id);
    const response = requireSuccessful(
      await call("POST", "/api/generate-smart-content", {
        ...fixtures.sessionContentRequest,
        childId,
        type: typeof fixtures.sessionContentRequest.type === "string"
          ? fixtures.sessionContentRequest.type
          : "progress_check",
      }),
      "יצירת תוכן למפגש",
    );
    const saved = await driver.readSessionNote(record.id);
    if (!saved || saved.child_id !== childId || saved.authorizedForTherapist !== true) {
      throw new Error("תיעוד המפגש אינו משויך לילד ולמטפל/ת הזמניים");
    }
    return { session: saved, generatedContent: response.json };
  });

  const preparationId = await run({
    module: "מפגשים, הכנה ודפי עבודה פרטיים",
    action: "שמירה ועריכת הכנת מפגש",
    confirmation: () => "הכנת המפגש והעריכה נטענו מחדש",
  }, async () => {
    const created = await driver.createSessionPreparation({
      ...fixtures.sessionPreparation,
      child_id: childId,
      therapist_id: userId,
    });
    await recordRow("session_preparations", created.id);
    const initial = requireSuccessful(
      await call("GET", `/api/session-preparations/${created.id}`),
      "טעינת הכנת מפגש",
    );
    requireSuccessful(
      await call("PATCH", `/api/session-preparations/${created.id}`, {
        therapist_instruction: "הערת בדיקה שנשמרה",
      }),
      "עריכת הכנת מפגש",
    );
    const saved = await driver.readSessionPreparation(created.id);
    if (!saved || saved.child_id !== childId || !Object.keys(asRecord(initial.json)).length) {
      throw new Error("הכנת המפגש לא נקשרה לתיק או לא נטענה");
    }
    return created.id;
  });

  await run({
    module: "תוכנית שנתית ותל״א פרטיות",
    action: "הפקה, טעינה והגנת תוכנית עבודה שנתית",
    confirmation: () => "התוכנית הופקה ונטענה; ניסיון החלפה ישירה של תוכנית פעילה נחסם ללא שינוי שלה",
  }, async () => {
    const response = requireSuccessful(
      await call("POST", "/api/annual-work-plans/generate", {
        ...fixtures.annualPlanRequest,
        childId,
      }),
      "הפקת תוכנית שנתית",
    );
    const body = requireJson(response, "הפקת תוכנית שנתית");
    const storedPlanId = stringField(body, "storedPlanId");
    await recordRow("annual_work_plans", storedPlanId);
    const saved = await driver.readAnnualPlan(childId);
    if (!saved) throw new Error("התוכנית השנתית לא נמצאה לאחר ההפקה");
    const reloaded = requireSuccessful(
      await call("GET", `/api/annual-work-plans/private/${childId}`),
      "טעינה חוזרת של תוכנית שנתית",
    );
    if (!Object.keys(asRecord(reloaded.json)).length) throw new Error("תגובת טעינת התוכנית ריקה");
    const rejectedReplacement = await call(
      "PUT",
      `/api/annual-work-plans/private/${childId}`,
      fixtures.annualPlanEdit,
    );
    if (rejectedReplacement.status !== 409) {
      throw new Error(`החלפת תוכנית שנתית פעילה לא נאכפה: HTTP ${rejectedReplacement.status}`);
    }
    const unchanged = await driver.readAnnualPlan(childId);
    if (!unchanged || JSON.stringify(unchanged) !== JSON.stringify(saved)) {
      throw new Error("ניסיון החלפת תוכנית פעילה שינה תוכן שלא היה אמור להשתנות");
    }
    return body;
  });

  await run({
    module: "מפגשים, הכנה ודפי עבודה פרטיים",
    action: "מחזור מפגשים מסתגל",
    confirmation: () => "המחזור והשלבים נשמרו, והכנת השלב הבא נטענה",
  }, async () => {
    const create = requireSuccessful(
      await call("POST", `/api/adaptive-session-cycles/private/${childId}`, fixtures.adaptiveCycleRequest),
      "יצירת מחזור מפגשים מסתגל",
    );
    const cycle = nestedRecord(create.json, "cycle");
    const cycleId = requireId(cycle, "id", "יצירת מחזור");
    adaptiveCycleId = cycleId;
    await recordRow("adaptive_session_cycles", cycleId);
    const steps = Array.isArray(cycle.steps) ? cycle.steps : [];
    for (const item of steps) {
      const stepId = stringField(item, "id");
      await recordRow("adaptive_session_steps", stepId);
    }
    const firstStepId = stringField(steps[0], "id");
    if (!firstStepId) throw new Error("לא נוצר שלב ראשון במחזור");
    const prepared = requireSuccessful(
      await call("POST", `/api/adaptive-session-cycles/${cycleId}/prepare-next`, {
        ...fixtures.adaptivePrepareNextRequest,
        stepId: firstStepId,
      }),
      "הכנת השלב הבא במחזור",
    );
    const step = nestedRecord(prepared.json, "step");
    const stepId = stringField(step, "id") ?? stringField(steps[0], "id");
    await recordRow("adaptive_session_steps", stepId);
    await recordRow("session_preparations", stringField(step, "linkedPreparationId"));
    adaptiveStepId = stepId ?? "";
    const reloaded = requireSuccessful(
      await call("GET", `/api/adaptive-session-cycles/private/${childId}`),
      "טעינת מחזור מפגשים",
    );
    if (!Object.keys(nestedRecord(reloaded.json, "cycle")).length) {
      throw new Error("המחזור לא נטען לאחר השמירה");
    }
    return { cycleId, stepId };
  });

  const uploadPath = `${childId}/qa-${session.journal.runId}.csv`;
  await session.recordStorageObject("child-documents", uploadPath);
  const originalCsv = fixtures.upload.bytes.toString("utf8");
  await run({
    module: "ששת מסלולי קבצים פרטיים",
    action: "העלאה והורדה חתומה של קובץ פרטי",
    confirmation: () => "הקובץ הורד מהקישור החתום; כותרות, שורות וזהות הבייטים אומתו",
    fileVerified: () => true,
  }, async () => {
    verifyCsvText(originalCsv);
    await driver.uploadPrivateObject({
      bucket: "child-documents",
      path: uploadPath,
      bytes: fixtures.upload.bytes,
      contentType: fixtures.upload.contentType,
    });
    const row = await driver.insertChildFile({
      childId,
      fileName: fixtures.upload.fileName,
      fileType: fixtures.upload.contentType,
      storagePath: uploadPath,
    });
    await recordRow("child_files", row.id);
    const signed = requireSuccessful(
      await call("POST", "/api/child-file-url", { fileId: row.id }),
      "יצירת קישור הורדה חתום",
    );
    const signedUrl = stringField(signed.json, "signedUrl");
    if (!signedUrl) throw new Error("לא התקבל קישור חתום");
    const download = requireSuccessful(await driver.downloadSignedUrl(signedUrl), "הורדת קובץ חתום");
    if (!download.bytes || createHash("sha256").update(download.bytes).digest("hex")
      !== createHash("sha256").update(fixtures.upload.bytes).digest("hex")) {
      throw new Error("הקובץ שהורד אינו זהה לבייטים שהועלו");
    }
    verifyCsvText(download.bytes.toString("utf8"));
    return download;
  });
  verifiedFileFlows += 1;

  await run({
    module: "ששת מסלולי קבצים פרטיים",
    action: "תל״א או דוח פרטי בפורמט DOCX",
    confirmation: () => "המסמך נשמר ב-Storage, נרשם לניקוי והורד לאימות פיזי",
    fileVerified: () => true,
  }, async () => {
    const iepReport = await driver.createIepReport(childId);
    await recordRow("ai_reports", iepReport.id);
    const response = requireSuccessful(
      await call("POST", "/api/iep-docx", { reportId: iepReport.id }),
      "הפקת DOCX של תל״א או דוח",
    );
    const body = requireJson(response, "הפקת DOCX של תל״א או דוח");
    const storagePath = stringField(body, "storagePath");
    const signedUrl = stringField(body, "signedUrl");
    if (!storagePath || !pathUnderChild(storagePath, childId) || !signedUrl) {
      throw new Error("נתיב Storage או קישור חתום חסר/מחוץ לתיק הילד");
    }
    await session.recordStorageObject("child-documents", storagePath);
    const download = await driver.downloadSignedUrl(signedUrl);
    requireDocx(download, fixtures.expectedHebrewByFile.childReport, "תל״א או דוח פרטי");
    return download;
  });
  verifiedFileFlows += 1;

  await run({
    module: "ששת מסלולי קבצים פרטיים",
    action: "DOCX של תוכנית עבודה שנתית",
    confirmation: () => "כותרת הקובץ, סוג התוכן והתוכן העברי אומתו פיזית",
    fileVerified: () => true,
  }, async () => {
    const response = requireSuccessful(
      await call("GET", `/api/annual-work-plans/private/${childId}/docx`),
      "הפקת DOCX של תוכנית שנתית",
    );
    verifyHeader(response, "content-disposition", ".docx");
    requireDocx(response, fixtures.expectedHebrewByFile.annualPlan, "תוכנית עבודה שנתית");
    return response;
  });
  verifiedFileFlows += 1;

  await run({
    module: "ששת מסלולי קבצים פרטיים",
    action: "DOCX של הכנת מפגש",
    confirmation: () => "הכנת המפגש הורדה ונבדקו כותרות ותוכן עברי",
    fileVerified: () => true,
  }, async () => {
    const response = requireSuccessful(
      await call("POST", `/api/session-preparations/${preparationId}/docx`),
      "הפקת DOCX של הכנת מפגש",
    );
    verifyHeader(response, "content-disposition", ".docx");
    requireDocx(response, fixtures.expectedHebrewByFile.sessionPreparation, "הכנת מפגש");
    return response;
  });
  verifiedFileFlows += 1;

  await run({
    module: "ששת מסלולי קבצים פרטיים",
    action: "DOCX של דף עבודה חזותי",
    confirmation: () => "דף העבודה הורד ונבדקו מכסה, כותרת ותוכן עברי",
    fileVerified: () => true,
  }, async () => {
    const response = requireSuccessful(
      await call("POST", "/api/visual-worksheets/docx", {
        ...fixtures.visualWorksheetRequest,
        childId,
        scope: "private",
      }),
      "הפקת DOCX של דף עבודה חזותי",
    );
    verifyHeader(response, "content-disposition", ".docx");
    requireDocx(response, fixtures.expectedHebrewByFile.visualWorksheet, "דף עבודה חזותי");
    return response;
  });
  verifiedFileFlows += 1;

  await run({
    module: "ששת מסלולי קבצים פרטיים",
    action: "DOCX של מחזור מפגשים מסתגל",
    confirmation: () => "מסמך הכנת שלב המחזור נוצר ואומת פיזית",
    fileVerified: () => true,
  }, async () => {
    const cyclesResponse = requireSuccessful(
      await call("GET", `/api/adaptive-session-cycles/private/${childId}`),
      "טעינת מחזור לפני יצירת המסמך",
    );
    const cycleId = requireId(nestedRecord(cyclesResponse.json, "cycle"), "id", "מחזור פעיל");
    const steps = nestedRecord(cyclesResponse.json, "cycle").steps;
    const firstStep = Array.isArray(steps) ? steps[0] : undefined;
    const stepId = stringField(firstStep, "id");
    if (!stepId) throw new Error("לא נמצא שלב להכנת מסמך");
    const response = requireSuccessful(
      await call("POST", `/api/adaptive-session-cycles/${cycleId}/steps/${stepId}/docx`, {}),
      "הפקת DOCX של מחזור מפגשים מסתגל",
    );
    verifyHeader(response, "content-disposition", ".docx");
    requireDocx(response, fixtures.expectedHebrewByFile.adaptiveCycle, "מחזור מפגשים מסתגל");
    return response;
  });
  verifiedFileFlows += 1;

  await run({
    module: "מפגשים, הכנה ודפי עבודה פרטיים",
    action: "תיעוד מפגש מתוך המחזור המסתגל",
    confirmation: () => "המפגש נשמר תחת מזהה השלב והמחזור התקדם לשלב הבא",
  }, async () => {
    if (!adaptiveCycleId || !adaptiveStepId) throw new Error("מזהי המחזור או השלב חסרים");
    const response = requireSuccessful(
      await call(
        "POST",
        `/api/adaptive-session-cycles/${adaptiveCycleId}/steps/${adaptiveStepId}/record`,
        fixtures.adaptiveRecordRequest,
      ),
      "תיעוד מפגש במחזור מסתגל",
    );
    await recordRow("sessions", adaptiveStepId);
    const nextStep = nestedRecord(response.json, "nextStep");
    adaptiveNextStepId = stringField(nextStep, "id") ?? "";
    if (!adaptiveNextStepId) throw new Error("לא נוצר שלב המשך להצעת התאמה");
    await recordRow("adaptive_session_steps", adaptiveNextStepId);
    return response;
  });

  await run({
    module: "מפגשים, הכנה ודפי עבודה פרטיים",
    action: "שמירת התאמה למחזור המפגשים",
    confirmation: () => "בחירת ההתאמה נשמרה והמחזור נטען מחדש",
  }, async () => {
    if (!adaptiveCycleId || !adaptiveNextStepId) throw new Error("מזהי שלב ההתאמה חסרים");
    requireSuccessful(
      await call(
        "POST",
        `/api/adaptive-session-cycles/${adaptiveCycleId}/steps/${adaptiveNextStepId}/adaptation`,
        fixtures.adaptiveAdaptationRequest,
      ),
      "שמירת התאמת מפגש",
    );
    const reloaded = requireSuccessful(
      await call("GET", `/api/adaptive-session-cycles/private/${childId}`),
      "טעינת מחזור לאחר התאמה",
    );
    if (!Object.keys(nestedRecord(reloaded.json, "cycle")).length) {
      throw new Error("המחזור לא נטען לאחר שמירת ההתאמה");
    }
    return reloaded;
  });

  await runQuestionnaireGateQaFlows({ session, driver, fixtures });

  return {
    childId,
    preparationId,
    recordedSteps: session.journal.actions.length - initialCount,
    verifiedFileFlows,
    journal: session.journal,
  };
}
