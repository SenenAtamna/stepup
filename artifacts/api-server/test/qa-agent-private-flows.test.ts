import { describe, expect, it, vi } from "vitest";
import { QaRunRecorder } from "../src/lib/qa-agent/recorder";
import { runPrivateWorkspaceQaFlows } from "../src/lib/qa-agent/private-flows";
import type {
  QaPrivateApiResponse,
  QaPrivateFlowDriver,
  QaPrivateFlowFixtures,
} from "../src/lib/qa-agent/private-flows";
import type { QaAgentSession } from "../src/lib/qa-agent/session";
import type { QaRunJournal } from "../src/lib/qa-agent/types";
import { resolveSelectedDomainCompletion } from "../src/lib/clinical-domain-selection";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const CHILD_ID = "11111111-1111-4111-8111-111111111111";
const CYCLE_ID = "22222222-2222-4222-8222-222222222222";
const STEP_ID = "33333333-3333-4333-8333-333333333333";
const NEXT_STEP_ID = "aaaaaaaa-1111-4111-8111-111111111111";
const FILE_ID = "44444444-4444-4444-8444-444444444444";
const PREPARATION_ID = "55555555-5555-4555-8555-555555555555";
const ADAPTIVE_PREPARATION_ID = "bbbbbbbb-2222-4222-8222-222222222222";
const REPORT_ID = "66666666-6666-4666-8666-666666666666";
const SESSION_ID = "77777777-7777-4777-8777-777777777777";
const PLAN_ID = "88888888-8888-4888-8888-888888888888";
const USER_ID = "99999999-9999-4999-8999-999999999999";

function makeDocx(text: string): Buffer {
  const fileName = Buffer.from("word/document.xml");
  const xml = Buffer.from(`<w:document><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(0, 8);
  local.writeUInt32LE(xml.length, 18);
  local.writeUInt32LE(xml.length, 22);
  local.writeUInt16LE(fileName.length, 26);
  const centralOffset = local.length + fileName.length + xml.length;
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt32LE(xml.length, 20);
  central.writeUInt32LE(xml.length, 24);
  central.writeUInt16LE(fileName.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + fileName.length, 12);
  end.writeUInt32LE(centralOffset, 16);
  return Buffer.concat([local, fileName, xml, central, fileName, end]);
}

function jsonResponse(json: unknown, status = 200): QaPrivateApiResponse {
  return { status, json };
}

function docxResponse(text: string, fileName = "qa.docx"): QaPrivateApiResponse {
  return {
    status: 200,
    headers: {
      "content-type": DOCX_MIME,
      "content-disposition": `attachment; filename="${fileName}"`,
    },
    bytes: makeDocx(text),
  };
}

function fixtures(): QaPrivateFlowFixtures {
  return {
    therapistProfile: {
      full_name: "מטפל QA",
      profession: "ריפוי בעיסוק",
      birth_date: "1990-01-01",
      phone: "0500000000",
    },
    child: { name: "ילד QA", age: 8, gender: "זכר" },
    childEdit: { name: "ילד QA מעודכן", age: 8, gender: "זכר" },
    incompleteClinicalProfile: {
      diagnosis: "אפרקציה",
      diagnosisStatus: "confirmed",
      selectedDomainIds: ["communication"],
      questionnaireAnswers: { communication: { expressive: "" } },
    },
    completeClinicalProfile: {
      diagnosis: "אפרקציה",
      diagnosisStatus: "confirmed",
      selectedDomainIds: ["communication", "fine_motor"],
      questionnaireAnswers: {
        communication: { expressive: "משתמש במשפטים קצרים" },
        fine_motor: { pencil: "אוחז בעיפרון באופן עצמאי" },
      },
    },
    goalsRequest: { profession: "occupational_therapist" },
    sessionContentRequest: { type: "parent_snapshot" },
    sessionNote: { observations: "תיעוד מפגש QA", engagement_level: 3 },
    sessionPreparation: { session_date: "2026-04-12", therapist_instruction: "תרגול ממוקד" },
    annualPlanRequest: {},
    annualPlanEdit: { planJson: { title: "תוכנית בדיקה ערוכה" } },
    visualWorksheetRequest: { templateId: "tracing-paths", difficulty: "easy" },
    adaptiveCycleRequest: {},
    adaptivePrepareNextRequest: { sessionDate: "2026-04-12" },
    adaptiveRecordRequest: {
      outcome: "in_progress",
      actualSupportLevel: "partial",
      sessionDate: "2026-04-12",
      therapistNote: "נדרש תרגול נוסף",
    },
    adaptiveAdaptationRequest: { accept: true },
    upload: {
      fileName: "qa-observations.csv",
      contentType: "text/csv",
      bytes: Buffer.from("תחום,תוצאה\nמוטוריקה,עבר\n", "utf8"),
    },
    expectedHebrewByFile: {
      childReport: "תוכנית לימודים אישית",
      annualPlan: "תוכנית עבודה שנתית",
      sessionPreparation: "הכנה ממוקדת למפגש הבא",
      visualWorksheet: "דף עבודה חזותי",
      adaptiveCycle: "הכנה ממוקדת למפגש הבא",
    },
  };
}

const GATE_CHILD_ID = "cccccccc-3333-4333-8333-333333333333";
const GATE_ACTIONS = [
  "חסימה בגיל חסר ושחרור לאחר תיקון הגיל",
  "חינוך מיוחד: ניקוי תחומים ישנים וקבלת ארבעה תחומים",
  "זיהוי שמות המקצוע קלינאות תקשורת וניתוח התנהגות",
  "מוטוריקה עדינה והשפעת אבחנה חופשית בתפקוד מוטורי",
];

/** Answers the gate requests with the same completion rules the real route uses. */
function createGateSimulator(options: { genericQuestionnaireFallback?: boolean; callsAiAfterGate?: boolean }) {
  let row: Record<string, unknown> = {};
  let profession = "";
  let created = 0;
  const professions: string[] = [];
  return {
    professions,
    child: () => ({ ...row }),
    seed(columns: Record<string, unknown>) { row = { ...row, ...columns }; },
    handle(method: string, path: string, body: unknown): QaPrivateApiResponse | null {
      const input = asTestRecord(body);
      if (path === "/api/profile") {
        profession = String(input.profession);
        professions.push(profession);
        return null;
      }
      if (method === "POST" && path === "/api/children" && ++created === 2) {
        return jsonResponse({ child: { id: GATE_CHILD_ID } }, 201);
      }
      if (method === "PATCH" && path === `/api/children/${GATE_CHILD_ID}`) {
        row = { ...row, age: input.age };
        return jsonResponse({ child: { id: GATE_CHILD_ID } });
      }
      if (path !== "/api/goal-recommendations" || input.childId !== GATE_CHILD_ID) return null;
      const effective = options.genericQuestionnaireFallback ? "כללי" : profession;
      const selection = resolveSelectedDomainCompletion(row, effective);
      const missingAge = row.age === null;
      if (missingAge || !selection.selectedDomainIds.length || selection.missingDomainIds.length) {
        return jsonResponse({
          code: "selected_profile_domains_incomplete",
          missingAge,
          missingDomainIds: selection.missingDomainIds,
        }, 400);
      }
      return jsonResponse({ reason: options.callsAiAfterGate ? "ok" : "insufficient_bank", recommendations: [] });
    },
  };
}

function createHarness(options: {
  unblockedPartialGate?: boolean;
  corruptAnnualDocx?: boolean;
  genericQuestionnaireFallback?: boolean;
  callsAiAfterGate?: boolean;
} = {}) {
  const gate = createGateSimulator(options);
  const records: QaRunJournal["actions"] = [];
  const journal = {
    version: 1,
    runId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    runTag: "qa-private-flows",
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    authUserIds: [USER_ID],
    profileIds: [USER_ID],
    privateChildIds: [],
    organizationIds: [],
    organizationChildIds: [],
    databaseRows: [],
    storageObjects: [],
    actions: records,
    cleanup: {
      status: "pending",
      storage: "pending",
      database: "pending",
      auth: "pending",
      errors: [],
    },
  } satisfies QaRunJournal;
  const storedObjects = new Map<string, Buffer>();
  let profileComplete = false;
  let annualPlan: Record<string, unknown> | null = null;
  let clinicalProfile: Record<string, unknown> | null = null;
  let savedGoals: Record<string, unknown>[] = [];
  let savedPreparation: Record<string, unknown> | null = null;

  const expected = fixtures();
  const request = vi.fn<QaPrivateFlowDriver["request"]>(async ({ method, path, authenticated, body }) => {
    if (!authenticated) return jsonResponse({ error: "unauthorized" }, 401);
    const gated = gate.handle(method, path, body);
    if (gated) return gated;
    if (method === "POST" && path === "/api/profile") {
      return jsonResponse({ profile: body });
    }
    if (method === "POST" && path === "/api/children") {
      return jsonResponse({ child: { id: CHILD_ID, ...asTestRecord(body) } }, 201);
    }
    if (method === "PATCH" && path === `/api/children/${CHILD_ID}`) {
      return jsonResponse({ child: body });
    }
    if (method === "POST" && path === "/api/goal-recommendations") {
      if (!profileComplete) {
        return options.unblockedPartialGate
          ? jsonResponse({ recommendations: [] })
          : jsonResponse({ code: "selected_profile_domains_incomplete" }, 400);
      }
      return jsonResponse({
        recommendations: [
          { id: "goal-1", description: "שיפור אחיזה", category: "fine_motor" },
          { id: "goal-2", description: "תכנון תנועה", category: "motor" },
          { id: "goal-3", description: "עצמאות", category: "daily_living" },
        ],
      });
    }
    if (method === "POST" && path === "/api/annual-work-plans/generate") {
      if (!profileComplete) return jsonResponse({ code: "selected_profile_domains_incomplete" }, 400);
      annualPlan = { id: PLAN_ID, title: "תוכנית בסיסית" };
      return jsonResponse({ storedPlanId: PLAN_ID, annualPlan });
    }
    if (method === "GET" && path === `/api/annual-work-plans/private/${CHILD_ID}/docx`) {
      if (!annualPlan) return jsonResponse({ error: "not found" }, 404);
      return options.corruptAnnualDocx
        ? { ...docxResponse(expected.expectedHebrewByFile.annualPlan), bytes: Buffer.from("undefined") }
        : docxResponse(expected.expectedHebrewByFile.annualPlan);
    }
    if (method === "GET" && path === `/api/annual-work-plans/private/${CHILD_ID}`) {
      return annualPlan ? jsonResponse({ plan: annualPlan }) : jsonResponse({ error: "not found" }, 404);
    }
    if (method === "PUT" && path === `/api/annual-work-plans/private/${CHILD_ID}`) {
      return jsonResponse({ error: "active_plan_is_not_replaced" }, 409);
    }
    if (method === "POST" && path === "/api/generate-smart-content") {
      return jsonResponse({ content: "נוצר תוכן בדיקה" });
    }
    if (method === "GET" && path === `/api/session-preparations/${PREPARATION_ID}`) {
      return jsonResponse({ preparation: savedPreparation });
    }
    if (method === "PATCH" && path === `/api/session-preparations/${PREPARATION_ID}`) {
      savedPreparation = { ...savedPreparation, ...asTestRecord(body) };
      return jsonResponse({ preparation: savedPreparation });
    }
    if (method === "POST" && path === `/api/session-preparations/${PREPARATION_ID}/docx`) {
      return docxResponse(expected.expectedHebrewByFile.sessionPreparation);
    }
    if (method === "POST" && path === "/api/iep-docx") {
      return jsonResponse({
        storagePath: `${CHILD_ID}/reports/iep.docx`,
        signedUrl: "https://qa.test/signed/iep",
      });
    }
    if (method === "POST" && path === `/api/adaptive-session-cycles/private/${CHILD_ID}`) {
      return jsonResponse({
        cycle: { id: CYCLE_ID, steps: [{ id: STEP_ID, status: "planned" }] },
      }, 201);
    }
    if (method === "POST" && path === `/api/adaptive-session-cycles/${CYCLE_ID}/prepare-next`) {
      return jsonResponse({
        step: { id: STEP_ID, status: "prepared", linkedPreparationId: ADAPTIVE_PREPARATION_ID },
      });
    }
    if (method === "GET" && path === `/api/adaptive-session-cycles/private/${CHILD_ID}`) {
      return jsonResponse({
        cycle: {
          id: CYCLE_ID,
          steps: [
            { id: STEP_ID, status: "prepared", linkedPreparationId: ADAPTIVE_PREPARATION_ID },
            { id: NEXT_STEP_ID, status: "planned" },
          ],
        },
      });
    }
    if (method === "POST" && path === `/api/adaptive-session-cycles/${CYCLE_ID}/steps/${STEP_ID}/docx`) {
      return docxResponse(expected.expectedHebrewByFile.adaptiveCycle);
    }
    if (method === "POST" && path === `/api/adaptive-session-cycles/${CYCLE_ID}/steps/${STEP_ID}/record`) {
      return jsonResponse({ recordedStep: { id: STEP_ID }, nextStep: { id: NEXT_STEP_ID } });
    }
    if (method === "POST" && path === `/api/adaptive-session-cycles/${CYCLE_ID}/steps/${NEXT_STEP_ID}/adaptation`) {
      return jsonResponse({ step: { id: NEXT_STEP_ID } });
    }
    if (method === "POST" && path === "/api/visual-worksheets/docx") {
      return docxResponse(expected.expectedHebrewByFile.visualWorksheet);
    }
    if (method === "POST" && path === "/api/child-file-url") {
      return jsonResponse({ signedUrl: "https://qa.test/signed/csv", fileName: "qa-observations.csv" });
    }
    throw new Error(`Unexpected test request ${method} ${path}`);
  });

  const session = {
    journal,
    recorder: new QaRunRecorder(records),
    therapist: { userId: USER_ID, accessToken: "test-access-token" },
    async recordChild(id: string) { journal.privateChildIds.push(id); },
    async recordDatabaseRow(table: string, id: string) {
      if (!journal.databaseRows.some((row) => row.table === table && row.id === id)) {
        journal.databaseRows.push({ table, id });
      }
    },
    async recordStorageObject(bucket: "child-documents" | "school-clinic-documents", path: string) {
      journal.storageObjects.push({ bucket, path });
    },
  } as unknown as QaAgentSession;

  const driver: QaPrivateFlowDriver = {
    mode: "deterministic",
    request,
    async downloadSignedUrl(url) {
      if (url.endsWith("/csv")) {
        return { status: 200, bytes: expected.upload.bytes };
      }
      return docxResponse(expected.expectedHebrewByFile.childReport);
    },
    async uploadPrivateObject({ path, bytes }) { storedObjects.set(path, Buffer.from(bytes)); },
    async downloadPrivateObject({ path }) {
      const bytes = storedObjects.get(path);
      if (!bytes) throw new Error("object missing");
      return Buffer.from(bytes);
    },
    async insertChildFile() { return { id: FILE_ID }; },
    async readProfile() {
      return {
        ...expected.therapistProfile,
        profession: expected.therapistProfile.profession,
      };
    },
    async saveClinicalChildProfile(_childId, profile) {
      clinicalProfile = profile;
      profileComplete = Object.values(asTestRecord(profile.questionnaireAnswers))
        .every((answers) => Object.values(asTestRecord(answers)).every((answer) =>
          typeof answer === "string" && answer.trim().length > 0));
    },
    async seedChildColumns(childId, columns) {
      expect(childId).toBe(GATE_CHILD_ID);
      gate.seed(columns);
    },
    async readChild(childId) {
      if (childId === GATE_CHILD_ID) return gate.child();
      return {
        diagnosis: clinicalProfile?.diagnosis === "אפרקציה" ? "אפרקסיה" : clinicalProfile?.diagnosis,
        diagnosisStatus: clinicalProfile?.diagnosisStatus,
        selectedDomainIds: clinicalProfile?.selectedDomainIds,
        questionnaireAnswers: clinicalProfile?.questionnaireAnswers,
        name: expected.childEdit.name,
        age: expected.childEdit.age,
      };
    },
    async saveApprovedGoals(_childId, goals) { savedGoals = goals; },
    async readApprovedGoals() { return savedGoals; },
    async createIepReport() { return { id: REPORT_ID }; },
    async saveSessionNote() { return { id: SESSION_ID }; },
    async readSessionNote() {
      return { id: SESSION_ID, child_id: CHILD_ID, authorizedForTherapist: true };
    },
    async createSessionPreparation() {
      savedPreparation = { id: PREPARATION_ID, child_id: CHILD_ID };
      return { id: PREPARATION_ID };
    },
    async readSessionPreparation() { return savedPreparation; },
    async readAnnualPlan() { return annualPlan; },
  };
  return { session, driver, journal, request, expected, gate };
}

function asTestRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

describe("runPrivateWorkspaceQaFlows", () => {
  it("confirms the private account, child, clinical, session, plan, and all six file flows", async () => {
    const harness = createHarness();
    const result = await runPrivateWorkspaceQaFlows({
      session: harness.session,
      driver: harness.driver,
      fixtures: harness.expected,
    });

    expect(result.verifiedFileFlows).toBe(6);
    expect(result.recordedSteps).toBeGreaterThanOrEqual(15);
    expect(result.journal.actions.every((action) => action.status === "confirmed")).toBe(true);
    expect(result.journal.privateChildIds).toContain(CHILD_ID);
    expect(result.journal.storageObjects).toEqual(expect.arrayContaining([
      { bucket: "child-documents", path: `${CHILD_ID}/qa-${result.journal.runId}.csv` },
      { bucket: "child-documents", path: `${CHILD_ID}/reports/iep.docx` },
    ]));
    expect(result.journal.databaseRows).toEqual(expect.arrayContaining([
      { table: "child_files", id: FILE_ID },
      { table: "ai_reports", id: REPORT_ID },
      { table: "annual_work_plans", id: PLAN_ID },
      { table: "session_preparations", id: PREPARATION_ID },
      { table: "session_preparations", id: ADAPTIVE_PREPARATION_ID },
      { table: "adaptive_session_cycles", id: CYCLE_ID },
      { table: "adaptive_session_steps", id: STEP_ID },
      { table: "adaptive_session_steps", id: NEXT_STEP_ID },
      { table: "sessions", id: STEP_ID },
    ]));
    expect(harness.request).toHaveBeenCalledWith(expect.objectContaining({
      method: "POST",
      path: "/api/child-file-url",
      authenticated: false,
    }));
  });

  it("marks an incorrectly open partial-profile gate as failed", async () => {
    const harness = createHarness({ unblockedPartialGate: true });

    await expect(runPrivateWorkspaceQaFlows({
      session: harness.session,
      driver: harness.driver,
      fixtures: harness.expected,
    })).rejects.toThrow(/המלצות בפרופיל חלקי לא נחסמו/);

    expect(harness.journal.actions.find((action) =>
      action.action === "חסימת המלצות ותוכנית בפרופיל חלקי")?.status).toBe("failed");
  });

  it("marks a malformed DOCX containing undefined as failed in the report", async () => {
    const harness = createHarness({ corruptAnnualDocx: true });

    await expect(runPrivateWorkspaceQaFlows({
      session: harness.session,
      driver: harness.driver,
      fixtures: harness.expected,
    })).rejects.toThrow(/DOCX|חתימת ZIP|פסול/);

    expect(harness.journal.actions.find((action) =>
      action.action === "DOCX של תוכנית עבודה שנתית")?.status).toBe("failed");
  });

  it("registers the gate, alias and fine-motor steps and restores the profession", async () => {
    const harness = createHarness();
    const result = await runPrivateWorkspaceQaFlows({
      session: harness.session,
      driver: harness.driver,
      fixtures: harness.expected,
    });

    expect(result.journal.actions.slice(-4).map((action) => [action.action, action.status])).toEqual(
      GATE_ACTIONS.map((action) => [action, "confirmed"]),
    );
    expect(result.journal.privateChildIds).toContain(GATE_CHILD_ID);
    expect(harness.gate.professions.at(-1)).toBe(harness.expected.therapistProfile.profession);
  });

  it.each([
    [{ genericQuestionnaireFallback: true }, GATE_ACTIONS[1]],
    [{ callsAiAfterGate: true }, GATE_ACTIONS[1]],
  ])("fails the alias step when the server misbehaves (%o)", async (options, failedAction) => {
    const harness = createHarness(options);

    await expect(runPrivateWorkspaceQaFlows({
      session: harness.session,
      driver: harness.driver,
      fixtures: harness.expected,
    })).rejects.toThrow();

    expect(harness.journal.actions.at(-1)).toMatchObject({ action: failedAction, status: "failed" });
    expect(harness.gate.professions.at(-1)).toBe(harness.expected.therapistProfile.profession);
  });
});
