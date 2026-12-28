import { runKindergartenPrivacyCanary } from "./organization-privacy-canary";
import { createHash } from "node:crypto";
import type { QaAgentSession } from "./session";
import { verifyDocxBuffer } from "./file-inspector";
import type { QaRunJournal } from "./types";

type JsonRecord = Record<string, unknown>;
type QaHttpMethod = "GET" | "POST" | "PUT" | "PATCH";

export type QaOrganizationPrincipal =
  | "manager"
  | "assignedTherapist"
  | "kindergartenTeacher"
  | "unassignedStaff"
  | "otherOrganizationUser";

export type QaOrganizationApiResponse = {
  status: number;
  headers?: Record<string, string | undefined>;
  json?: unknown;
  bytes?: Buffer;
};

export type QaOrganizationMember = {
  userId: string;
  profileId: string;
};

export type QaOrganizationSetup = {
  organizationId: string;
  foreignOrganizationId: string;
  members: Record<QaOrganizationPrincipal, QaOrganizationMember>;
};

export type QaOrganizationFlowDriver = {
  /** A deterministic contract adapter. This module never creates a live HTTP or AI client. */
  mode: "deterministic";
  provisionOrganization(input: {
    recordOrganization(organizationId: string): Promise<void>;
    recordTeamMember(userId: string, profileId: string): Promise<void>;
  }): Promise<QaOrganizationSetup>;
  request(input: {
    method: QaHttpMethod;
    path: string;
    principal: QaOrganizationPrincipal;
    organizationId: string;
    body?: unknown;
  }): Promise<QaOrganizationApiResponse>;
  downloadSignedUrl(url: string): Promise<QaOrganizationApiResponse>;
  /** Raw stored content of a journaled QA profile, bypassing API sanitization. */
  readClinicalProfileContent(profileId: string): Promise<Record<string, unknown>>;
  writeClinicalProfileContent(profileId: string, content: Record<string, unknown>): Promise<void>;
  readStorageObject(input: {
    bucket: "school-clinic-documents";
    path: string;
  }): Promise<Buffer>;
};

export type QaOrganizationFlowFixtures = {
  class: JsonRecord;
  child: JsonRecord;
  childEdit: JsonRecord;
  educationalSetting: JsonRecord;
  ecologicalEducationalSetting: JsonRecord;
  incompleteClinicalProfile: JsonRecord;
  completeClinicalProfile: JsonRecord;
  clinicalGoalRequest: JsonRecord;
  kindergartenProfile: JsonRecord;
  kindergartenGoalRequest: JsonRecord;
  goalEdits: JsonRecord[];
  observation: JsonRecord;
  session: JsonRecord;
  iep: JsonRecord;
  iepEdit: JsonRecord;
  organizationPlanDocument: JsonRecord;
  ecologicalConfiguration: JsonRecord;
  ecologicalContribution: JsonRecord;
  ecologicalDraftRequest: JsonRecord;
  ecologicalPlan: JsonRecord;
  ecologicalPlanEdit: JsonRecord;
  report: JsonRecord;
  expectedHebrewByFile: {
    organizationIep: string;
    organizationPlan: string;
    ecologicalPlan: string;
    organizationReport: string;
  };
};

export type QaOrganizationFlowResult = {
  organizationId: string;
  childId: string;
  recordedSteps: number;
  verifiedFileFlows: number;
  journal: QaRunJournal;
};

const MODULE_SETUP = "ארגון, צוות וילדים";
const MODULE_PROFILE = "פרופיל מקצועי, מטרות ותוכניות ארגוניות";
const MODULE_RECORDS = "תצפיות, מפגשים ותוכניות";
const MODULE_FILES = "מסמכי ארגון וקובצי DOCX";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function nestedRecord(value: unknown, key: string): JsonRecord {
  return asRecord(asRecord(value)[key]);
}

function stringField(value: unknown, key: string): string | null {
  const field = asRecord(value)[key];
  return typeof field === "string" && field.trim() ? field.trim() : null;
}

function requireSuccessful(response: QaOrganizationApiResponse, action: string): QaOrganizationApiResponse {
  if (response.status < 200 || response.status >= 300) {
    const body = asRecord(response.json);
    const safeErrorCodes: Record<string, string> = {
      "פרטי הילד/ה או המסלול אינם תקינים": "invalid_child_or_track",
      "יש להזין שם וכיתה תקינים": "invalid_name_or_class",
      "נא להזין גיל תקין": "invalid_age",
      "סטטוס ילד/ה אינו תקין": "invalid_status",
      "יש לבחור מסלול לפני שמסמנים אותו כבחירה ידנית": "manual_track_missing",
      "סוג המסגרת אינו תקין": "invalid_education_setting_type",
      "יש לציין שנת לימודים לשיוך המסגרת": "school_year_missing",
      "הכיתה אינה זמינה בארגון שנבחר.": "organization_class_unavailable",
      "אפשר לשייך ילד/ה רק לכיתה פעילה.": "organization_class_archived",
      "יש לעדכן בפרופיל המשתמש מקצוע נתמך לפני מילוי השאלון": "unsupported_profession",
      "פרטי הפרופיל חורגים מהמגבלות או אינם תקינים": "invalid_profile_content",
      "יש למלא לפחות פרט מקצועי אחד לפני שמירת הפרופיל": "profile_details_required",
    };
    const rawCode = stringField(body, "code");
    const errorMessage = stringField(body, "error");
    const errorCode = rawCode && /^[a-z0-9_-]{1,80}$/iu.test(rawCode)
      ? rawCode
      : errorMessage
        ? safeErrorCodes[errorMessage]
          ?? (/start_?date/iu.test(errorMessage) ? "assignment_start_date"
            : /assignment|therapist|membership|primary/iu.test(errorMessage) ? "assignment_contract"
              : /class|school.?year|education|setting/iu.test(errorMessage) ? "class_or_setting_contract"
                : /function|schema cache|does not exist|column/iu.test(errorMessage) ? "schema_mismatch"
                    : /row-level security|policy violation/iu.test(errorMessage) ? "database_policy"
                  : /null value|not-null/iu.test(errorMessage) ? "required_field_missing"
                    : /duplicate|unique/iu.test(errorMessage) ? "duplicate_record"
                      : /date|uuid|invalid input syntax/iu.test(errorMessage) ? "invalid_field_format"
                        : "unclassified_request_error")
        : undefined;
    throw new Error(`${action}: השרת החזיר HTTP ${response.status}${errorCode ? ` (${errorCode})` : ""}`);
  }
  return response;
}

function requireId(value: unknown, key: string, action: string): string {
  const id = stringField(value, key);
  if (!id) throw new Error(`${action}: מזהה רשומה חסר`);
  return id;
}

function organizationDocx(response: QaOrganizationApiResponse, expectedHebrew: string, action: string): Buffer {
  requireSuccessful(response, action);
  const headers = response.headers ?? {};
  const contentType = Object.entries(headers)
    .find(([name]) => name.toLowerCase() === "content-type")?.[1]?.toLowerCase() ?? "";
  const disposition = Object.entries(headers)
    .find(([name]) => name.toLowerCase() === "content-disposition")?.[1] ?? "";
  if (!contentType.includes(DOCX_MIME)) throw new Error(`${action}: סוג התוכן אינו DOCX`);
  if (disposition && !/\.docx(?:["';]|$)/iu.test(disposition)) {
    throw new Error(`${action}: שם הקובץ אינו DOCX`);
  }
  if (!response.bytes) throw new Error(`${action}: תוכן הקובץ חסר`);
  verifyDocxBuffer(response.bytes, { expectedStrings: [expectedHebrew] });
  return response.bytes;
}

function responseHasId(value: unknown, id: string): boolean {
  return JSON.stringify(value).includes(id);
}

function readChildId(response: QaOrganizationApiResponse, action: string): string {
  return requireId(nestedRecord(response.json, "child"), "id", action);
}

function hasForbiddenDiagnosis(value: unknown, diagnosis: string): boolean {
  const visited = new Set<object>();
  const visit = (current: unknown): boolean => {
    if (typeof current === "string") return Boolean(diagnosis) && current.includes(diagnosis);
    if (!current || typeof current !== "object") return false;
    if (visited.has(current)) return false;
    visited.add(current);
    if (Array.isArray(current)) return current.some(visit);
    return Object.entries(current as JsonRecord).some(([key, child]) =>
      /^(diagnosis|diagnosisStatus|medicalDiagnosis)$/iu.test(key) || visit(child));
  };
  return visit(value);
}

function assertRecommendations(value: unknown, action: string): JsonRecord[] {
  const recommendations = asRecord(value).recommendations;
  if (!Array.isArray(recommendations) || recommendations.length < 3 || recommendations.length > 6) {
    throw new Error(`${action}: נדרשו 3 עד 6 מטרות מאושרות`);
  }
  const goals = recommendations.filter((item): item is JsonRecord =>
    Boolean(item) && typeof item === "object" && !Array.isArray(item));
  if (goals.length !== recommendations.length || goals.some((goal) =>
    typeof goal.id !== "string" || typeof goal.description !== "string" || !goal.description.trim())) {
    throw new Error(`${action}: רשימת המטרות המאושרות אינה תקינה`);
  }
  return goals;
}

function containsChild(value: unknown, childId: string): boolean {
  return responseHasId(value, childId);
}

function safeOrganizationChildPath(path: string, organizationId: string, childId: string): boolean {
  return path.startsWith(`${organizationId}/${childId}/`)
    && path.split("/").every((part) => part.length > 0 && part !== "." && part !== "..");
}

function completeQaTachiPlanContent(responsiblePersonId: string): JsonRecord {
  const functionalDomains = [
    "לימודי",
    "שפתי / תקשורתי",
    "רגשי / התנהגותי",
    "חברתי",
    "מוטורי / חושי",
    "כישורי חיים והתארגנות",
  ];
  return {
    values: { evaluation_stage: "גיבוש תחילת שנה" },
    repeatSections: {
      functional_profile: functionalDomains.map((functional_domain, index) => ({
        id: `qa-profile-${index + 1}`,
        values: { functional_domain, strengths: "", support_focus: "" },
      })),
      tachi_goals: [{
        id: "qa-goal-1",
        values: {
          goal_area: "חברתי והשתתפות בקבוצת השווים",
          annual_goal: "ישתתף במשחק עם קבוצת השווים.",
          class_curriculum_link: "השתתפות בפעילות חברתית במסגרת הלימודים.",
          goal_baseline: "נדרשת הזמנה ותיווך של מבוגר.",
          goal_success_criteria: "יצטרף ל־4 מתוך 5 הזדמנויות.",
          goal_timeframe: "עד הערכת הביניים",
          goal_responsible_role: "מחנכת / גננת",
          goal_responsible_person_id: responsiblePersonId,
        },
        objectives: Array.from({ length: 3 }, (_, index) => ({
          id: `qa-objective-${index + 1}`,
          values: {
            objective: `יעד בדיקה ${index + 1}`,
            success_criteria: "ב־4 מתוך 5 הזדמנויות",
            timeframe: "עד ינואר",
            accommodation_types: ["התאמה"],
            accommodations: "תמיכה חזותית במעבר.",
            responsible_role: "מחנכת / גננת",
            responsible_person_id: responsiblePersonId,
          },
        })),
      }],
    },
  };
}

/**
 * Runs organization-only QA through an injected deterministic adapter. Created
 * organization IDs and team identities are persisted to the cleanup journal at
 * provisioning time; child, class, database, and Storage IDs are recorded as
 * soon as their responses expose them.
 */
export async function runOrganizationWorkspaceQaFlows(input: {
  session: QaAgentSession;
  driver: QaOrganizationFlowDriver;
  fixtures: QaOrganizationFlowFixtures;
}): Promise<QaOrganizationFlowResult> {
  const { session, driver, fixtures } = input;
  if (driver.mode !== "deterministic") {
    throw new Error("בדיקות B3 דורשות מתאם דטרמיניסטי; קריאות AI חיות אינן מופעלות כאן");
  }

  const firstAction = session.journal.actions.length;
  let verifiedFileFlows = 0;
  let organizationId = "";
  let childId = "";
  let classId = "";
  let iepId = "";
  let planDocumentId = "";
  let ecologicalPlanId = "";
  let reportId = "";
  let reportStoragePath = "";
  let clinicalProfileId = "";
  let kindergartenProfileId = "";

  const setup = await session.recorder.run({
    module: MODULE_SETUP,
    action: "הקמת ארגון מבודד וחברי צוות זמניים",
    confirmation: () => "נוצרו מזהי הארגונים ואנשי הצוות ונרשמו ביומן הניקוי",
  }, async () => driver.provisionOrganization({
    recordOrganization: (id) => session.recordOrganization(id),
    recordTeamMember: (userId, profileId) => session.recordOrganizationTeamMember(userId, profileId),
  }));

  organizationId = setup.organizationId;
  if (!session.journal.organizationIds.includes(setup.organizationId)
    || !session.journal.organizationIds.includes(setup.foreignOrganizationId)) {
    await session.recordOrganization(setup.organizationId);
    await session.recordOrganization(setup.foreignOrganizationId);
  }
  for (const member of Object.values(setup.members)) {
    if (!session.journal.authUserIds.includes(member.userId)
      || !session.journal.profileIds.includes(member.profileId)) {
      await session.recordOrganizationTeamMember(member.userId, member.profileId);
    }
  }

  const call = (
    method: QaHttpMethod,
    path: string,
    body?: unknown,
    principal: QaOrganizationPrincipal = "manager",
    selectedOrganizationId = organizationId,
  ) => driver.request({
    method,
    path,
    principal,
    organizationId: selectedOrganizationId,
    ...(body === undefined ? {} : { body }),
  });
  const recordRow = async (table: string, id: string | null) => {
    if (id) await session.recordDatabaseRow(table, id);
  };
  const workspacePath = (id: string, selectedOrganization = organizationId) =>
    `/api/school-clinic/workspace?organization_id=${encodeURIComponent(selectedOrganization)}&child_id=${encodeURIComponent(id)}`;

  await session.recorder.run({
    module: MODULE_SETUP,
    action: "טעינת סביבת הארגון והגדרת מסגרות",
    confirmation: () => "מרחב הארגון נטען וסוגי המסגרות הדרושים לבדיקה הוגדרו",
  }, async () => {
    const workspace = requireSuccessful(
      await call("GET", "/api/school-clinic/workspace"),
      "טעינת סביבת הארגון",
    );
    const enabledSettingTypes = [
      stringField(fixtures.educationalSetting, "settingType"),
      stringField(fixtures.ecologicalEducationalSetting, "settingType"),
    ].filter((value): value is string => Boolean(value));
    if (enabledSettingTypes.length === 0) {
      throw new Error("חסרים סוגי מסגרות בנתוני בדיקת הארגון");
    }
    const settings = requireSuccessful(
      await call("PUT", "/api/school-clinic/educational-settings", { enabledSettingTypes }),
      "הגדרת סוגי המסגרות בארגון",
    );
    return { workspace, settings };
  });

  const classResponse = await session.recorder.run({
    module: MODULE_SETUP,
    action: "יצירת כיתה ארגונית",
    confirmation: () => "הכיתה נוצרה והמזהה נרשם ביומן הניקוי",
  }, async () => requireSuccessful(
    await call("POST", "/api/school-clinic/classes", fixtures.class),
    "יצירת כיתה",
  ));
  classId = requireId(nestedRecord(classResponse.json, "class"), "id", "יצירת כיתה");
  await recordRow("organization_classes", classId);

  const assignmentsStartDate = stringField(fixtures.session, "date")
    ?? new Date().toISOString().slice(0, 10);
  const childResponse = await session.recorder.run({
    module: MODULE_SETUP,
    action: "יצירת ילד ארגוני ושיוך צוות",
    confirmation: () => "תיק הילד נוצר עם שיוכי הצוות ומזהה הילד נרשם מיד",
  }, async () => requireSuccessful(
    await call("POST", "/api/school-clinic/children", {
      ...fixtures.child,
      className: stringField(fixtures.class, "name") ?? "",
      classId,
      assignments: [
        {
          therapistId: setup.members.assignedTherapist.userId,
          role: "מובילה",
          startDate: assignmentsStartDate,
        },
        {
          therapistId: setup.members.kindergartenTeacher.userId,
          role: "מטפלת נוספת",
          startDate: assignmentsStartDate,
        },
      ],
    }),
    "יצירת ילד ארגוני",
  ));
  childId = readChildId(childResponse, "יצירת ילד ארגוני");
  await session.recordChild(childId, true);

  await session.recorder.run({
    module: MODULE_SETUP,
    action: "עדכון פרטי הילד והמסגרת החינוכית",
    confirmation: () => "פרטי הילד והמסגרת נשמרו ונטענו מחדש",
  }, async () => {
    requireSuccessful(await call(
      "PATCH",
      `/api/school-clinic/children/${childId}`,
      { ...fixtures.childEdit, classId },
    ), "עדכון פרטי הילד");
    requireSuccessful(await call(
      "PUT",
      `/api/school-clinic/children/${childId}/educational-setting`,
      fixtures.educationalSetting,
    ), "שמירת מסגרת חינוכית");
    const reloaded = requireSuccessful(
      await call("GET", workspacePath(childId)),
      "טעינה חוזרת של הילד",
    );
    if (!containsChild(reloaded.json, childId)) throw new Error("הילד לא הופיע לאחר טעינה חוזרת");
    return reloaded;
  });

  await session.recorder.run({
    module: MODULE_SETUP,
    action: "מעבר מסלול, ארכיון ושחזור",
    confirmation: () => "המסלול השתנה, הארכיון נטען והמסלול הקודם שוחזר",
  }, async () => {
    requireSuccessful(await call(
      "PUT",
      `/api/school-clinic/children/${childId}/educational-setting`,
      fixtures.ecologicalEducationalSetting,
    ), "החלפת מסגרת למסלול אקולוגי");
    requireSuccessful(await call("PATCH", `/api/school-clinic/children/${childId}`, {
      ...fixtures.childEdit,
      activeTrack: "ecological_tala",
      activeTrackManuallySet: true,
    }), "שינוי מסלול");
    const archived = requireSuccessful(
      await call("GET", `/api/school-clinic/children/${childId}/track-archive`),
      "טעינת ארכיון מסלולים",
    );
    if (!archived.json) throw new Error("תגובת הארכיון חסרה");
    requireSuccessful(await call("PATCH", `/api/school-clinic/children/${childId}`, {
      ...fixtures.childEdit,
      activeTrack: "tachi",
      activeTrackManuallySet: true,
    }), "שחזור המסלול");
    requireSuccessful(await call(
      "PUT",
      `/api/school-clinic/children/${childId}/educational-setting`,
      fixtures.educationalSetting,
    ), "החזרת המסגרת למסלול תח״י");
    return archived;
  });

  for (const principal of ["manager", "assignedTherapist"] as const) {
    await session.recorder.run({
      module: MODULE_SETUP,
      action: principal === "manager" ? "אימות גישת מנהל/ת לתיק" : "אימות גישת מטפל/ת משויך/ת לתיק",
      confirmation: () => "המשתמש המורשה טען את תיק הילד בארגון הנכון",
    }, async () => {
      const response = requireSuccessful(await call(
        "GET",
        workspacePath(childId),
        undefined,
        principal,
      ), "טעינת תיק על ידי משתמש מורשה");
      if (!containsChild(response.json, childId)) throw new Error("המשתמש המורשה לא קיבל את תיק הילד");
      return response;
    });
  }

  await session.recorder.run({
    module: MODULE_SETUP,
    action: "חסימת איש צוות שאינו משויך",
    confirmation: () => "הגישה לתיק של משתמש שאינו משויך נדחתה",
  }, async () => {
    const response = await call(
      "GET",
      workspacePath(childId),
      undefined,
      "unassignedStaff",
    );
    if (![403, 404].includes(response.status)
      && !asRecord(response.json).accessDenied) {
      throw new Error(`איש צוות שאינו משויך לא נחסם: HTTP ${response.status}`);
    }
    return response;
  });

  await session.recorder.run({
    module: MODULE_SETUP,
    action: "חסימת גישה מארגון אחר",
    confirmation: () => "הארגון האחר לא קיבל גישה לילד או אפשרות לערוך אותו",
  }, async () => {
    const read = await call(
      "GET",
      workspacePath(childId, setup.foreignOrganizationId),
      undefined,
      "otherOrganizationUser",
      setup.foreignOrganizationId,
    );
    if (![403, 404].includes(read.status) && !asRecord(read.json).accessDenied) {
      throw new Error(`הארגון האחר לא נחסם בקריאה: HTTP ${read.status}`);
    }
    const write = await call(
      "PATCH",
      `/api/school-clinic/children/${childId}`,
      fixtures.childEdit,
      "otherOrganizationUser",
      setup.foreignOrganizationId,
    );
    if (![403, 404].includes(write.status)) {
      throw new Error(`הארגון האחר לא נחסם בכתיבה: HTTP ${write.status}`);
    }
    return { read, write };
  });

  await session.recorder.run({
    module: MODULE_PROFILE,
    action: "חסימת המלצות בפרופיל קליני חלקי",
    confirmation: () => "השרת חסם את ההמלצות לפני השלמת הפרופיל ולא החזיר מטרות",
  }, async () => {
    const saved = requireSuccessful(await call(
      "PUT",
      `/api/school-clinic/children/${childId}/professional-profile`,
      { content: fixtures.incompleteClinicalProfile },
      "assignedTherapist",
    ), "שמירת פרופיל קליני חלקי");
    const profile = nestedRecord(saved.json, "profile");
    const profileId = requireId(profile, "id", "שמירת פרופיל קליני חלקי");
    await recordRow("school_clinic_child_profiles", profileId);
    const blocked = await call(
      "POST",
      `/api/school-clinic/children/${childId}/ieps/recommend-goals`,
      { profileId, ...fixtures.clinicalGoalRequest },
      "assignedTherapist",
    );
    if (blocked.status < 400 || blocked.status >= 500 || Array.isArray(asRecord(blocked.json).recommendations)) {
      throw new Error(`פרופיל חלקי לא נחסם לפני המלצות: HTTP ${blocked.status}`);
    }
    return blocked;
  });

  await session.recorder.run({
    module: MODULE_PROFILE,
    action: "שמירת פרופיל קליני מלא",
    confirmation: () => "הפרופיל המלא נשמר והמזהה נרשם ביומן",
  }, async () => {
    const response = requireSuccessful(await call(
      "PUT",
      `/api/school-clinic/children/${childId}/professional-profile`,
      { content: fixtures.completeClinicalProfile },
      "assignedTherapist",
    ), "שמירת פרופיל קליני מלא");
    const profile = nestedRecord(response.json, "profile");
    clinicalProfileId = requireId(profile, "id", "שמירת פרופיל קליני מלא");
    await recordRow("school_clinic_child_profiles", clinicalProfileId);
    return profile;
  });
  await session.recorder.run({
    module: MODULE_PROFILE,
    action: "טעינה חוזרת של פרופיל קליני מלא",
    confirmation: () => "הפרופיל המקצועי המלא חזר במרחב המורשה",
  }, async () => {
    const response = requireSuccessful(await call(
      "GET",
      workspacePath(childId),
      undefined,
      "assignedTherapist",
    ), "טעינת פרופיל קליני");
    if (!responseHasId(response.json, clinicalProfileId)) throw new Error("הפרופיל הקליני לא נמצא בטעינה החוזרת");
    return response;
  });

  const clinicalGoals = await session.recorder.run({
    module: MODULE_PROFILE,
    action: "המלצה, שמירה וסנכרון מטרות קליניות",
    confirmation: (goals) => `${goals.length} מטרות מאושרות נשמרו וסונכרנו לתיק`,
  }, async () => {
    const recommendationResponse = requireSuccessful(await call(
      "POST",
      `/api/school-clinic/children/${childId}/ieps/recommend-goals`,
      { ...fixtures.clinicalGoalRequest, profileId: clinicalProfileId },
      "assignedTherapist",
    ), "המלצת מטרות קליניות");
    const goals = assertRecommendations(recommendationResponse.json, "המלצת מטרות קליניות");
    const stored: JsonRecord[] = [];
    for (const [index, goal] of goals.entries()) {
      const edit = fixtures.goalEdits[index] ?? {};
      const response = requireSuccessful(await call(
        "POST",
        `/api/school-clinic/children/${childId}/goals`,
        {
          ...edit,
          title: typeof edit.title === "string" ? edit.title : goal.description,
          category: typeof goal.category === "string" ? goal.category : "כללי",
          progress: 0,
          ownerTherapistId: setup.members.assignedTherapist.userId,
          shared: true,
        },
        "assignedTherapist",
      ), "שמירת מטרה קלינית");
      const savedGoal = nestedRecord(response.json, "goal");
      await recordRow("school_clinic_goals", stringField(savedGoal, "id"));
      stored.push(savedGoal);
    }
    requireSuccessful(await call(
      "POST",
      `/api/school-clinic/children/${childId}/active-goals/sync`,
      {},
      "assignedTherapist",
    ), "סנכרון מטרות פעילות");
    const reload = requireSuccessful(await call(
      "GET",
      workspacePath(childId),
      undefined,
      "assignedTherapist",
    ), "טעינת מטרות לאחר סנכרון");
    if (!stored.every((goal) => stringField(goal, "id") && responseHasId(reload.json, stringField(goal, "id")!))) {
      throw new Error("המטרות לא נשמרו בתיק לאחר הסנכרון");
    }
    return goals;
  });
  void clinicalGoals;

  const teacherProfile = await session.recorder.run({
    module: MODULE_PROFILE,
    action: "שמירת פרופיל גננת בארבעת תחומי הגן",
    confirmation: () => "פרופיל הגננת נשמר ומזהה הרשומה נרשם ביומן",
  }, async () => {
    const response = requireSuccessful(await call(
      "PUT",
      `/api/school-clinic/children/${childId}/professional-profile`,
      { content: fixtures.kindergartenProfile },
      "kindergartenTeacher",
    ), "שמירת פרופיל גננת");
    const profile = nestedRecord(response.json, "profile");
    kindergartenProfileId = requireId(profile, "id", "שמירת פרופיל גננת");
    await recordRow("school_clinic_child_profiles", kindergartenProfileId);
    return profile;
  });
  const attemptedDiagnosis = typeof fixtures.kindergartenProfile.diagnosis === "string"
    ? fixtures.kindergartenProfile.diagnosis
    : "";

  await session.recorder.run({
    module: MODULE_PROFILE,
    action: "הסרת אבחנה רפואית מפרופיל גננת",
    confirmation: () => "פרופיל הגננת נשמר ללא אבחנה רפואית או סטטוס אבחנה",
  }, async () => {
    if (hasForbiddenDiagnosis(teacherProfile, attemptedDiagnosis)) {
      throw new Error("תגובת פרופיל הגננת כללה שדה או טקסט של אבחנה רפואית");
    }
    const response = requireSuccessful(await call(
      "GET",
      workspacePath(childId),
      undefined,
      "kindergartenTeacher",
    ), "טעינת פרופיל גננת");
    if (hasForbiddenDiagnosis(response.json, attemptedDiagnosis)) {
      throw new Error("תיק הילד שהוחזר לגננת כלל אבחנה רפואית");
    }
    return response;
  });

  await session.recorder.run({
    module: MODULE_PROFILE,
    action: "המלצת מטרות גן ללא אבחנה רפואית",
    confirmation: () => "הגננת קיבלה מטרות מאושרות מתחומי הגן ללא חשיפת אבחנה",
  }, async () => {
    const response = requireSuccessful(await call(
      "POST",
      `/api/school-clinic/children/${childId}/ieps/recommend-goals`,
      { ...fixtures.kindergartenGoalRequest, profileId: kindergartenProfileId },
      "kindergartenTeacher",
    ), "המלצת מטרות גן");
    assertRecommendations(response.json, "המלצת מטרות גן");
    if (hasForbiddenDiagnosis(response.json, attemptedDiagnosis)) {
      throw new Error("תגובת המלצות הגן כללה אבחנה רפואית");
    }
    return response;
  });

  await runKindergartenPrivacyCanary({
    recorder: session.recorder,
    module: MODULE_PROFILE,
    readContent: () => driver.readClinicalProfileContent(kindergartenProfileId),
    writeContent: (content) => driver.writeClinicalProfileContent(kindergartenProfileId, content),
    loadTeacherWorkspace: async () => {
      const response = requireSuccessful(await call(
        "GET",
        workspacePath(childId),
        undefined,
        "kindergartenTeacher",
      ), "טעינת תיק לגננת לאחר שתילת קנרית");
      if (!JSON.stringify(response.json).includes(kindergartenProfileId)) {
        throw new Error("תיק הגננת לא כלל את הפרופיל שנבדק");
      }
      return response.json;
    },
    generateTeacherReport: async () => {
      const reportsPath = `/api/school-clinic/children/${childId}/reports`;
      // With no session of her own the route stops after authorization and
      // profession checks, without calling the AI.
      for (const type of ["summary", "parent_snapshot"]) {
        const gate = await call("POST", reportsPath, { type }, "kindergartenTeacher");
        if (gate.status !== 422) {
          throw new Error(`נתיב הדוחות לגננת (${type}): ציפינו ל-422 לפני תיעוד מפגש, התקבל HTTP ${gate.status}`);
        }
      }
      const documented = requireSuccessful(await call(
        "POST",
        `/api/school-clinic/children/${childId}/sessions`,
        {
          type: "גננת",
          note: "השתתפות בשגרת הבוקר עם תמיכה חזותית",
          date: new Date().toISOString().slice(0, 10),
          formData: { profession: "גננת", worked_goals: [] },
        },
        "kindergartenTeacher",
      ), "תיעוד מפגש גננת");
      await recordRow("school_clinic_sessions", stringField(nestedRecord(documented.json, "session"), "id"));
      // The only live AI call of this check.
      const generated = requireSuccessful(await call(
        "POST",
        reportsPath,
        { type: "parent_snapshot" },
        "kindergartenTeacher",
      ), "יצירת עדכון להורים לגננת");
      const report = nestedRecord(generated.json, "report");
      const id = requireId(report, "id", "יצירת עדכון להורים לגננת");
      await recordRow("school_clinic_reports", id);
      await session.recordStorageObject("school-clinic-documents", `${organizationId}/${childId}/reports/${id}.docx`);
      return report;
    },
  });

  await session.recorder.run({
    module: MODULE_RECORDS,
    action: "שמירה וטעינה חוזרת של תצפית ארגונית",
    confirmation: () => "התצפית נשמרה ונטענה מחדש בתיק הארגוני",
  }, async () => {
    const response = requireSuccessful(await call(
      "POST",
      `/api/school-clinic/children/${childId}/observations`,
      { observations: [fixtures.observation] },
      "assignedTherapist",
    ), "שמירת תצפית");
    const observations = Array.isArray(asRecord(response.json).observations)
      ? asRecord(response.json).observations as unknown[]
      : [];
    if (!observations.some((row) =>
      stringField(row, "childId") === childId && stringField(row, "id"))) {
      throw new Error("התצפית לא קושרה לילד הארגוני");
    }
    for (const row of observations) {
      await recordRow("school_clinic_observations", stringField(row, "id"));
    }
    const reload = requireSuccessful(await call(
      "GET",
      workspacePath(childId),
      undefined,
      "assignedTherapist",
    ), "טעינת תצפית");
    if (!reload.json) throw new Error("לא התקבלה תצפית בטעינה החוזרת");
    return reload;
  });

  await session.recorder.run({
    module: MODULE_RECORDS,
    action: "תיעוד וטעינה חוזרת של מפגש ארגוני",
    confirmation: () => "המפגש נשמר עם שיוך הילד והארגון ונטען מחדש",
  }, async () => {
    const response = requireSuccessful(await call(
      "POST",
      `/api/school-clinic/children/${childId}/sessions`,
      fixtures.session,
      "assignedTherapist",
    ), "תיעוד מפגש ארגוני");
    const sessionRow = nestedRecord(response.json, "session");
    if (stringField(sessionRow, "child_id") !== childId
      || stringField(sessionRow, "organization_id") !== organizationId) {
      throw new Error("המפגש לא קושר לילד ולארגון הנכונים");
    }
    await recordRow("school_clinic_sessions", stringField(sessionRow, "id"));
    const reload = requireSuccessful(await call(
      "GET",
      workspacePath(childId),
      undefined,
      "assignedTherapist",
    ), "טעינת מפגש ארגוני");
    if (!reload.json) throw new Error("לא התקבל מפגש בטעינה החוזרת");
    return reload;
  });

  await session.recorder.run({
    module: MODULE_RECORDS,
    action: "יצירת טיוטת תל״א ארגונית",
    confirmation: () => "טיוטת התל״א נוצרה והמזהה נרשם ביומן",
  }, async () => {
    const response = requireSuccessful(await call(
      "POST",
      `/api/school-clinic/children/${childId}/ieps`,
      { ...fixtures.iep, sourceProfileId: clinicalProfileId },
      "assignedTherapist",
    ), "יצירת טיוטת תל״א");
    const iep = nestedRecord(response.json, "iep");
    iepId = requireId(iep, "id", "יצירת טיוטת תל״א");
    await recordRow("school_clinic_ieps", iepId);
    return iep;
  });

  await session.recorder.run({
    module: MODULE_RECORDS,
    action: "עריכת תל״א ארגונית וטעינה חוזרת",
    confirmation: () => "טיוטת התל״א עודכנה ונשמרה בטעינה חוזרת",
  }, async () => {
    requireSuccessful(await call(
      "PATCH",
      `/api/school-clinic/children/${childId}/ieps/${iepId}`,
      fixtures.iepEdit,
      "assignedTherapist",
    ), "עריכת תל״א");
    const reload = requireSuccessful(await call(
      "GET",
      workspacePath(childId),
      undefined,
      "assignedTherapist",
    ), "טעינת תל״א");
    if (!responseHasId(reload.json, iepId)) throw new Error("התל״א לא הופיעה לאחר העריכה");
    return reload;
  });

  await session.recorder.run({
    module: MODULE_RECORDS,
    action: "יצירת מסמך תוכנית ארגוני",
    confirmation: () => "מסמך התוכנית נוצר והמזהה נרשם ביומן",
  }, async () => {
    const response = requireSuccessful(await call(
      "POST",
      `/api/school-clinic/children/${childId}/plan-documents`,
      {
        ...fixtures.organizationPlanDocument,
        content: completeQaTachiPlanContent(setup.members.kindergartenTeacher.userId),
      },
      "kindergartenTeacher",
    ), "יצירת מסמך תוכנית ארגוני");
    const planDocument = nestedRecord(response.json, "document");
    planDocumentId = requireId(planDocument, "id", "יצירת מסמך תוכנית ארגוני");
    await recordRow("organization_plan_documents", planDocumentId);
    return planDocument;
  });
  const approvalResponse = await session.recorder.run({
    module: MODULE_RECORDS,
    action: "אישור מוסדי של תוכנית ארגונית",
    confirmation: () => "מנהל/ת הארגון אישר/ה את המסמך והסטטוס חזר מאושר",
  }, async () => {
    const response = requireSuccessful(await call(
      "POST",
      `/api/school-clinic/children/${childId}/plan-documents/${planDocumentId}/approve`,
      {},
      "manager",
    ), "אישור תוכנית ארגונית");
    if (stringField(response.json, "status") !== "approved") {
      throw new Error("סטטוס מסמך התוכנית לא עבר לאישור מוסדי");
    }
    return response;
  });
  void approvalResponse;

  const ecologicalPath = `/api/school-clinic/children/${childId}/ecological?schoolYear=${encodeURIComponent(String(fixtures.ecologicalConfiguration.schoolYear ?? ""))}&period=${encodeURIComponent(String(fixtures.ecologicalConfiguration.period ?? "beginning"))}`;
  await session.recorder.run({
    module: MODULE_RECORDS,
    action: "עדכון הגדרות ותוכן תל״א אקולוגית",
    confirmation: () => "הגדרות, תרומה מקצועית וטיוטת התוכנית האקולוגית נשמרו",
  }, async () => {
    requireSuccessful(await call(
      "PUT",
      `/api/school-clinic/children/${childId}/educational-setting`,
      fixtures.ecologicalEducationalSetting,
    ), "החלפת מסגרת לתל״א אקולוגית");
    requireSuccessful(await call("PATCH", `/api/school-clinic/children/${childId}`, {
      ...fixtures.childEdit,
      activeTrack: "ecological_tala",
      activeTrackManuallySet: true,
    }), "מעבר למסלול תל״א אקולוגית");
    const ecologicalWorkspace = requireSuccessful(
      await call("GET", ecologicalPath, undefined, "manager"),
      "טעינת הגדרות אקולוגיות",
    );
    const ecologicalState = asRecord(ecologicalWorkspace.json);
    const currentEnvironments = Array.isArray(ecologicalState.environments)
      ? ecologicalState.environments
      : [];
    if (!currentEnvironments.length) throw new Error("חסרות סביבות בתוכנית האקולוגית");
    const environments = currentEnvironments.map((item, index) => {
      const environment = asRecord(item);
      const id = stringField(environment, "id");
      const label = stringField(environment, "label");
      if (!id || !label) throw new Error("סביבת תל״א אקולוגית אינה תקינה");
      return {
        id,
        label: index === 0 ? `${label.slice(0, 115)} QA` : label,
      };
    });
    const expectedVersion = typeof ecologicalState.configVersion === "number"
      ? ecologicalState.configVersion
      : Number(fixtures.ecologicalConfiguration.expectedVersion ?? 0);
    requireSuccessful(await call(
      "POST",
      ecologicalPath,
      {
        ...fixtures.ecologicalConfiguration,
        action: "configuration",
        expectedVersion,
        environments,
      },
      "manager",
    ), "שמירת הגדרות אקולוגיות");
    requireSuccessful(await call(
      "POST",
      ecologicalPath,
      { action: "contribution", ...fixtures.ecologicalContribution },
      "assignedTherapist",
    ), "שמירת תרומה אקולוגית");
    const savedContributionWorkspace = requireSuccessful(
      await call("GET", ecologicalPath, undefined, "manager"),
      "טעינת התרומה האקולוגית",
    );
    const contributions = Array.isArray(asRecord(savedContributionWorkspace.json).contributions)
      ? asRecord(savedContributionWorkspace.json).contributions as unknown[]
      : [];
    const savedContribution = contributions.find((item) =>
      stringField(item, "author_id") === setup.members.assignedTherapist.userId);
    const sourceId = stringField(savedContribution, "id");
    if (!sourceId) throw new Error("התרומה המקצועית לא הופיעה בבחירת המקורות");
    const sourceIds = [sourceId];
    const configVersion = typeof asRecord(savedContributionWorkspace.json).configVersion === "number"
      ? asRecord(savedContributionWorkspace.json).configVersion as number
      : Number(fixtures.ecologicalConfiguration.configVersion ?? 0);
    const draft = requireSuccessful(await call(
      "POST",
      ecologicalPath,
      { ...fixtures.ecologicalDraftRequest, action: "draft", sourceIds },
      "manager",
    ), "יצירת טיוטה אקולוגית");
    requireSuccessful(await call(
      "POST",
      ecologicalPath,
      { ...fixtures.ecologicalPlan, action: "plan", sourceIds, configVersion },
      "manager",
    ), "שמירת תוכנית אקולוגית");
    requireSuccessful(await call(
      "POST",
      ecologicalPath,
      { ...fixtures.ecologicalPlanEdit, action: "plan", sourceIds, configVersion },
      "manager",
    ), "עדכון תוכנית אקולוגית");
    const reload = requireSuccessful(await call("GET", ecologicalPath, undefined, "manager"), "טעינת תוכנית אקולוגית");
    const plans = Array.isArray(asRecord(reload.json).plans) ? asRecord(reload.json).plans as unknown[] : [];
    ecologicalPlanId = stringField(plans[0], "id") ?? stringField(asRecord(draft.json), "planId") ?? "";
    if (!ecologicalPlanId && plans[0]) {
      ecologicalPlanId = requireId(plans[0], "id", "שמירת תוכנית אקולוגית");
    }
    if (!ecologicalPlanId) throw new Error("מזהה התוכנית האקולוגית לא חזר לאחר השמירה");
    await recordRow("organization_ecological_plans", ecologicalPlanId);
    return reload;
  });

  await session.recorder.run({
    module: MODULE_FILES,
    action: "יצירת דוח ארגוני ורישום קובץ ב-Storage",
    confirmation: () => "הדוח נוצר ונתיב הקובץ הארגוני נרשם מיד ביומן",
  }, async () => {
    const response = requireSuccessful(await call(
      "POST",
      `/api/school-clinic/children/${childId}/reports`,
      fixtures.report,
      "assignedTherapist",
    ), "יצירת דוח ארגוני");
    const report = nestedRecord(response.json, "report");
    reportId = requireId(report, "id", "יצירת דוח ארגוני");
    if (report.documentReady !== true) throw new Error("הדוח לא סומן כמוכן להורדה");
    reportStoragePath = `${organizationId}/${childId}/reports/${reportId}.docx`;
    if (!safeOrganizationChildPath(reportStoragePath, organizationId, childId)) {
      throw new Error("נתיב הדוח אינו נמצא בתיק הארגון והילד שנבדקים");
    }
    await recordRow("school_clinic_reports", reportId);
    await session.recordStorageObject("school-clinic-documents", reportStoragePath);
    return report;
  });

  const inspectDirectDocx = async (input: {
    action: string;
    path: string;
    expected: string;
    principal: QaOrganizationPrincipal;
    prepare?: () => Promise<void>;
  }) => {
    await session.recorder.run({
      module: MODULE_FILES,
      action: input.action,
      confirmation: () => "קובץ DOCX תקין, מכיל תוכן עברי צפוי ונבדק פיזית",
      fileVerified: () => true,
    }, async () => {
      await input.prepare?.();
      return organizationDocx(
        await call("GET", input.path, undefined, input.principal),
        input.expected,
        input.action,
      );
    });
    verifiedFileFlows += 1;
  };

  await inspectDirectDocx({
    action: "בדיקת מסמך תל״א ארגונית DOCX",
    path: `/api/school-clinic/children/${childId}/ieps/${iepId}/docx`,
    expected: fixtures.expectedHebrewByFile.organizationIep,
    principal: "assignedTherapist",
  });
  await inspectDirectDocx({
    action: "בדיקת מסמך תוכנית ארגוני DOCX",
    path: `/api/school-clinic/children/${childId}/plan-documents/${planDocumentId}/docx`,
    expected: fixtures.expectedHebrewByFile.organizationPlan,
    principal: "manager",
    prepare: async () => {
      requireSuccessful(await call(
        "PUT",
        `/api/school-clinic/children/${childId}/educational-setting`,
        fixtures.educationalSetting,
        "manager",
      ), "הכנת מסגרת לתוכנית הראשית");
      requireSuccessful(await call(
        "PATCH",
        `/api/school-clinic/children/${childId}`,
        { ...fixtures.childEdit, activeTrack: "tachi", activeTrackManuallySet: true },
        "manager",
      ), "הכנת מסלול תח״י");
    },
  });
  await inspectDirectDocx({
    action: "בדיקת מסמך תל״א אקולוגית DOCX",
    path: `/api/school-clinic/children/${childId}/ecological/${ecologicalPlanId}/docx?schoolYear=${encodeURIComponent(String(fixtures.ecologicalConfiguration.schoolYear ?? ""))}&period=${encodeURIComponent(String(fixtures.ecologicalConfiguration.period ?? "beginning"))}`,
    expected: fixtures.expectedHebrewByFile.ecologicalPlan,
    principal: "manager",
    prepare: async () => {
      requireSuccessful(await call(
        "PUT",
        `/api/school-clinic/children/${childId}/educational-setting`,
        fixtures.ecologicalEducationalSetting,
        "manager",
      ), "הכנת מסגרת לתל״א אקולוגית");
      requireSuccessful(await call(
        "PATCH",
        `/api/school-clinic/children/${childId}`,
        { ...fixtures.childEdit, activeTrack: "ecological_tala", activeTrackManuallySet: true },
        "manager",
      ), "הכנת מסלול אקולוגי");
    },
  });

  await session.recorder.run({
    module: MODULE_FILES,
    action: "בדיקת דוח ארגוני מאוחסן וקישור חתום",
    confirmation: () => "הדוח נמצא בדלי הארגוני, ההורדה החתומה תואמת וה-DOCX תקין",
    fileVerified: () => true,
  }, async () => {
    const link = requireSuccessful(await call(
      "GET",
      `/api/school-clinic/children/${childId}/reports/${reportId}/docx`,
      undefined,
      "assignedTherapist",
    ), "קבלת קישור דוח");
    const signedUrl = stringField(link.json, "signedUrl");
    if (!signedUrl) throw new Error("קישור חתום לדוח חסר");
    const downloaded = organizationDocx(
      await driver.downloadSignedUrl(signedUrl),
      fixtures.expectedHebrewByFile.organizationReport,
      "הורדת דוח בקישור חתום",
    );
    const stored = await driver.readStorageObject({
      bucket: "school-clinic-documents",
      path: reportStoragePath,
    });
    verifyDocxBuffer(stored, { expectedStrings: [fixtures.expectedHebrewByFile.organizationReport] });
    if (createHash("sha256").update(downloaded).digest("hex")
      !== createHash("sha256").update(stored).digest("hex")) {
      throw new Error("הקובץ שבדלי אינו תואם להורדה מהקישור החתום");
    }
    return downloaded;
  });
  verifiedFileFlows += 1;

  return {
    organizationId,
    childId,
    recordedSteps: session.journal.actions.length - firstAction,
    verifiedFileFlows,
    journal: session.journal,
  };
}
