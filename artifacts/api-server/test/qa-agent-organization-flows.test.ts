import { describe, expect, it, vi } from "vitest";
import { QaRunRecorder } from "../src/lib/qa-agent/recorder";
import {
  runOrganizationWorkspaceQaFlows,
  type QaOrganizationApiResponse,
  type QaOrganizationFlowDriver,
  type QaOrganizationFlowFixtures,
  type QaOrganizationPrincipal,
} from "../src/lib/qa-agent/organization-flows";
import type { QaAgentSession } from "../src/lib/qa-agent/session";
import type { QaRunJournal } from "../src/lib/qa-agent/types";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const RUN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ORG_ID = "11111111-1111-4111-8111-111111111111";
const FOREIGN_ORG_ID = "22222222-2222-4222-8222-222222222222";
const CHILD_ID = "33333333-3333-4333-8333-333333333333";
const CLASS_ID = "44444444-4444-4444-8444-444444444444";
const PROFILE_ID = "55555555-5555-4555-8555-555555555555";
const KINDERGARTEN_PROFILE_ID = "66666666-6666-4666-8666-666666666666";
const IEP_ID = "77777777-7777-4777-8777-777777777777";
const PLAN_ID = "88888888-8888-4888-8888-888888888888";
const ECO_ID = "99999999-9999-4999-8999-999999999999";
const ECO_CONTRIBUTION_ID = "abababab-abab-4bab-8bab-abababababab";
const REPORT_ID = "aaaaaaaa-bbbb-4aaa-8aaa-aaaaaaaaaaaa";
const OBSERVATION_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SESSION_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const GOAL_IDS = [
  "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  "ffffffff-ffff-4fff-8fff-ffffffffffff",
];
const TEAM_IDS: Record<QaOrganizationPrincipal, string> = {
  manager: "12121212-1212-4121-8121-121212121212",
  assignedTherapist: "13131313-1313-4131-8131-131313131313",
  kindergartenTeacher: "14141414-1414-4141-8141-141414141414",
  unassignedStaff: "15151515-1515-4151-8151-151515151515",
  otherOrganizationUser: "16161616-1616-4161-8161-161616161616",
};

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

function docxResponse(text: string, corrupt = false): QaOrganizationApiResponse {
  return {
    status: 200,
    headers: {
      "content-type": DOCX_MIME,
      "content-disposition": 'attachment; filename="organization-test.docx"',
    },
    bytes: corrupt ? Buffer.from("undefined", "utf8") : makeDocx(text),
  };
}

function jsonResponse(json: unknown, status = 200): QaOrganizationApiResponse {
  return { status, json };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function fixtures(): QaOrganizationFlowFixtures {
  return {
    class: { name: "קבוצת בדיקה", kind: "class", schoolYear: "2026-2027" },
    child: {
      name: "ילד בדיקה",
      age: 5,
      status: "פעיל",
      activeTrack: "tachi",
      activeTrackManuallySet: true,
      educationalSettingType: "mainstream_personal_eligibility",
      educationalSettingSchoolYear: "2026-2027",
    },
    childEdit: { name: "ילד בדיקה מעודכן", age: 5, status: "פעיל" },
    educationalSetting: { settingType: "mainstream_personal_eligibility", schoolYear: "2026-2027" },
    ecologicalEducationalSetting: { settingType: "special_ed_kindergarten", schoolYear: "2026-2027" },
    incompleteClinicalProfile: {
      diagnosis: "אבחנה רפואית בדיקה",
      diagnosisStatus: "confirmed",
      selectedDomainIds: ["communication_language"],
      answers: {},
      background: "",
      strengths: "",
      adaptations: "",
      notes: {},
    },
    completeClinicalProfile: {
      diagnosis: "אבחנה רפואית בדיקה",
      diagnosisStatus: "confirmed",
      selectedDomainIds: ["communication_language", "cognitive_executive"],
      answers: { ot_cl_01: ["משפטים"], ot_ce_01: ["עצמאי"] },
      notes: {},
      background: "מידע תפקודי בדיקה",
      strengths: "חוזקות בדיקה",
      adaptations: "התאמות בדיקה",
    },
    clinicalGoalRequest: { schoolYear: "2026-2027" },
    kindergartenProfile: {
      diagnosis: "אבחנה רפואית בדיקה",
      diagnosisStatus: "confirmed",
      selectedDomainIds: ["kindergarten_routines", "kindergarten_communication", "kindergarten_play_social", "kindergarten_transitions"],
      answers: {
        kt_routine_participation: ["משתתף"],
        kt_express_needs: ["מבקש"],
        kt_play_choices: ["משחק"],
        kt_transition_response: ["נעזר"],
      },
      background: "",
      strengths: "",
      adaptations: "",
      notes: {},
    },
    kindergartenGoalRequest: { schoolYear: "2026-2027" },
    goalEdits: [{ title: "יעד תפקודי ראשון" }, { title: "יעד תפקודי שני" }, { title: "יעד תפקודי שלישי" }],
    observation: { description: "תצפית בדיקה", location: "גן", date: "2026-05-01", time: "10:00" },
    session: {
      type: "occupational_therapist",
      note: "מפגש בדיקה",
      date: "2026-05-01",
      formData: { profession: "occupational_therapist", worked_goals: [] },
    },
    iep: {
      schoolYear: "2026-2027",
      period: "beginning",
      content: {
        title: "טיוטת תל״א ארגונית",
        goals: [{ description: "מטרה תפקודית", category: "תפקוד" }],
      },
      sourceProfileId: PROFILE_ID,
    },
    iepEdit: {
      content: {
        title: "טיוטת תל״א מעודכנת",
        goals: [{ description: "מטרה תפקודית מעודכנת", category: "תפקוד" }],
      },
    },
    organizationPlanDocument: {
      documentType: "tachi_inclusion_plan",
      schoolYear: "2026-2027",
      period: "beginning",
      expectedVersion: 0,
      status: "submitted",
      content: { title: "תוכנית ארגונית", sections: {} },
    },
    ecologicalConfiguration: {
      schoolYear: "2026-2027",
      period: "beginning",
      expectedVersion: 0,
      configVersion: 0,
      environments: [],
    },
    ecologicalContribution: {
      schoolYear: "2026-2027",
      period: "beginning",
      expectedVersion: 0,
      content: {
        answers: {},
        notes: {},
        environmentAnswers: {},
        environmentNotes: {},
        domainEvidence: {},
        goalProgressStatuses: {},
      },
    },
    ecologicalDraftRequest: {
      schoolYear: "2026-2027",
      period: "beginning",
      sourceIds: [],
      expectedVersion: 0,
    },
    ecologicalPlan: {
      schoolYear: "2026-2027",
      period: "beginning",
      sourceIds: [],
      expectedVersion: 0,
      configVersion: 0,
      status: "draft",
      context: { team: "צוות בדיקה" },
      goals: [],
    },
    ecologicalPlanEdit: {
      schoolYear: "2026-2027",
      period: "beginning",
      sourceIds: [],
      expectedVersion: 1,
      configVersion: 0,
      status: "draft",
      context: { team: "צוות בדיקה מעודכן" },
      goals: [],
    },
    report: { type: "summary" },
    expectedHebrewByFile: {
      organizationIep: "תל״א ארגונית",
      organizationPlan: "תוכנית ארגונית",
      ecologicalPlan: "תל״א אקולוגית",
      organizationReport: "סיכום טיפול",
    },
  };
}

const TEACHER_SESSION_ID = "dddddddd-4444-4444-8444-444444444444";
const TEACHER_REPORT_ID = "eeeeeeee-5555-4555-8555-555555555555";

function createHarness(options: {
  allowUnassigned?: boolean;
  allowForeignOrganization?: boolean;
  leakKindergartenDiagnosis?: boolean;
  corruptDocx?: boolean;
  leakMedicalCondition?: boolean;
  blockTeacherReports?: boolean;
  leakReportDiagnosis?: boolean;
} = {}) {
  let teacherSessionSaved = false;
  const records: QaRunJournal["actions"] = [];
  const journal = {
    version: 1,
    runId: RUN_ID,
    runTag: "qa-organization-flows",
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    authUserIds: ["10101010-1010-4101-8101-101010101010"],
    profileIds: ["10101010-1010-4101-8101-101010101010"],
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
  const reportBytes = makeDocx("סיכום טיפול");
  const storedProfiles = new Map<string, Record<string, unknown>>();
  const savedGoals: string[] = [];
  let partialProfileSaved = false;
  let ecologicalContributionSaved = false;
  let ecologicalPlanSaved = false;
  let ecologicalConfigVersion = 0;
  const expected = fixtures();
  const recordOrganization = vi.fn(async (id: string) => {
    if (!journal.organizationIds.includes(id)) journal.organizationIds.push(id);
  });
  const recordTeamMember = vi.fn(async (userId: string, profileId: string) => {
    if (!journal.authUserIds.includes(userId)) journal.authUserIds.push(userId);
    if (!journal.profileIds.includes(profileId)) journal.profileIds.push(profileId);
  });

  const request = vi.fn<QaOrganizationFlowDriver["request"]>(async ({
    method,
    path,
    principal,
    organizationId,
    body,
  }) => {
    if (principal === "kindergartenTeacher" && method === "POST" && path.endsWith("/sessions")) {
      teacherSessionSaved = true;
      return jsonResponse({ session: { id: TEACHER_SESSION_ID } }, 201);
    }
    if (principal === "kindergartenTeacher" && method === "POST" && path.endsWith("/reports")) {
      if (options.blockTeacherReports) return jsonResponse({ error: "forbidden" }, 403);
      if (!teacherSessionSaved) return jsonResponse({ code: "requires_documented_session" }, 422);
      return jsonResponse({ report: {
        id: TEACHER_REPORT_ID,
        content: { summary: options.leakReportDiagnosis ? "QA_CANARY_DIAGNOSIS_901" : "עדכון תפקודי" },
      } }, 201);
    }
    if (method === "GET" && path === "/api/school-clinic/workspace") {
      return jsonResponse({ organizationId, children: [] });
    }
    if (method === "POST" && path === "/api/school-clinic/classes") {
      return jsonResponse({ class: { id: CLASS_ID, ...asRecord(body) } }, 201);
    }
    if (method === "PUT" && path === "/api/school-clinic/educational-settings") {
      return jsonResponse({ enabledSettingTypes: asRecord(body).enabledSettingTypes });
    }
    if (method === "POST" && path === "/api/school-clinic/children") {
      return jsonResponse({ child: { id: CHILD_ID, ...asRecord(body) } }, 201);
    }
    if (path === `/api/school-clinic/children/${CHILD_ID}/track-archive`) {
      return jsonResponse({ archivedTracks: [{ track: "tachi" }] });
    }
    if (method === "GET" && path.includes("/api/school-clinic/workspace?")) {
      if (principal === "unassignedStaff") {
        return options.allowUnassigned ? jsonResponse({ child: { id: CHILD_ID } }) : jsonResponse({ accessDenied: true }, 403);
      }
      if (organizationId !== ORG_ID || principal === "otherOrganizationUser") {
        if (options.allowForeignOrganization && principal === "otherOrganizationUser") {
          return jsonResponse({ child: { id: CHILD_ID } });
        }
        return jsonResponse({ accessDenied: true }, 404);
      }
      return jsonResponse({
        child: { id: CHILD_ID },
        children: [{ id: CHILD_ID }],
        professionalProfiles: [...storedProfiles.entries()]
          .filter(([id]) => principal !== "kindergartenTeacher" || id === KINDERGARTEN_PROFILE_ID)
          .map(([id, profile]) => ({
            id,
            ...(principal === "kindergartenTeacher"
              ? Object.fromEntries(Object.entries(profile).filter(([key]) =>
                  options.leakMedicalCondition && key === "medical_condition"
                    ? true
                    : !/diagnos|medical.?condition/i.test(key)))
              : profile),
          })),
        goals: savedGoals.map((id) => ({ id })),
        ieps: [{ id: IEP_ID }],
        observations: [{ id: OBSERVATION_ID }],
        sessions: [{ id: SESSION_ID }],
      });
    }
    if (method === "PATCH" && path === `/api/school-clinic/children/${CHILD_ID}`) {
      if (principal === "otherOrganizationUser") return jsonResponse({ error: "forbidden" }, 403);
      return jsonResponse({ child: { id: CHILD_ID, ...asRecord(body) } });
    }
    if (method === "PUT" && path === `/api/school-clinic/children/${CHILD_ID}/educational-setting`) {
      return jsonResponse({ setting: body });
    }
    if (method === "PUT" && path === `/api/school-clinic/children/${CHILD_ID}/professional-profile`) {
      const content = asRecord(asRecord(body).content);
      const isTeacher = principal === "kindergartenTeacher";
      const id = isTeacher ? KINDERGARTEN_PROFILE_ID : PROFILE_ID;
      const safeContent = isTeacher
        ? Object.fromEntries(Object.entries(content).filter(([key]) => key !== "diagnosis" && key !== "diagnosisStatus"))
        : content;
      storedProfiles.set(id, safeContent);
      partialProfileSaved = !isTeacher && content.selectedDomainIds === expected.incompleteClinicalProfile.selectedDomainIds;
      const returnedContent = options.leakKindergartenDiagnosis && isTeacher
        ? content
        : safeContent;
      return jsonResponse({
        profile: {
          id,
          therapistId: TEAM_IDS[principal],
          profession: isTeacher ? "kindergarten_teacher" : "occupational_therapist",
          content: returnedContent,
          isComplete: isTeacher || !partialProfileSaved,
        },
      });
    }
    if (method === "POST" && path === `/api/school-clinic/children/${CHILD_ID}/ieps/recommend-goals`) {
      const profileId = asRecord(body).profileId;
      if (profileId === PROFILE_ID && partialProfileSaved) {
        return jsonResponse({ error: "selected_profile_domains_incomplete" }, 400);
      }
      const recommendations = GOAL_IDS.map((id, index) => ({
        id,
        description: `מטרה מאושרת ${index + 1}`,
        category: "תפקוד",
      }));
      return jsonResponse(options.leakKindergartenDiagnosis && principal === "kindergartenTeacher"
        ? { recommendations, diagnosis: "אבחנה רפואית בדיקה" }
        : { recommendations });
    }
    if (method === "POST" && path === `/api/school-clinic/children/${CHILD_ID}/goals`) {
      const id = GOAL_IDS[savedGoals.length] ?? GOAL_IDS[0];
      savedGoals.push(id);
      return jsonResponse({ goal: { id, ...asRecord(body) } }, 201);
    }
    if (method === "POST" && path === `/api/school-clinic/children/${CHILD_ID}/active-goals/sync`) {
      return jsonResponse({ syncedCount: savedGoals.length });
    }
    if (method === "POST" && path === `/api/school-clinic/children/${CHILD_ID}/observations`) {
      return jsonResponse({
        observations: [{
          id: OBSERVATION_ID,
          childId: CHILD_ID,
          ...expected.observation,
        }],
      });
    }
    if (method === "POST" && path === `/api/school-clinic/children/${CHILD_ID}/sessions`) {
      return jsonResponse({
        session: {
          id: SESSION_ID,
          child_id: CHILD_ID,
          organization_id: ORG_ID,
          ...asRecord(body),
        },
      }, 201);
    }
    if (method === "POST" && path === `/api/school-clinic/children/${CHILD_ID}/ieps`) {
      return jsonResponse({ iep: { id: IEP_ID, ...asRecord(body) } }, 201);
    }
    if (method === "PATCH" && path === `/api/school-clinic/children/${CHILD_ID}/ieps/${IEP_ID}`) {
      return jsonResponse({ iep: { id: IEP_ID, ...asRecord(body) } });
    }
    if (method === "POST" && path === `/api/school-clinic/children/${CHILD_ID}/plan-documents`) {
      return jsonResponse({ document: { id: PLAN_ID, status: "submitted", ...asRecord(body) } }, 201);
    }
    if (method === "POST" && path === `/api/school-clinic/children/${CHILD_ID}/plan-documents/${PLAN_ID}/approve`) {
      return jsonResponse({ id: PLAN_ID, status: "approved" });
    }
    if (method === "GET" && path.includes(`/api/school-clinic/children/${CHILD_ID}/ecological?`)) {
      return jsonResponse({
        plans: ecologicalPlanSaved ? [{ id: ECO_ID, version: 2 }] : [],
        contributions: ecologicalContributionSaved
          ? [{
              id: ECO_CONTRIBUTION_ID,
              author_id: TEAM_IDS.assignedTherapist,
              profession: "occupational_therapist",
              content: asRecord(expected.ecologicalContribution.content),
            }]
          : [],
        configVersion: ecologicalConfigVersion,
        environments: [{ id: "env_qa", label: "חצר" }],
      });
    }
    if (method === "POST" && path.startsWith(`/api/school-clinic/children/${CHILD_ID}/ecological?`)) {
      const action = asRecord(body).action;
      if (action === "draft") return jsonResponse({ content: { title: "תוכנית אקולוגית" }, expectedVersion: 0 });
      if (action === "configuration") ecologicalConfigVersion += 1;
      if (action === "contribution") ecologicalContributionSaved = true;
      if (action === "plan") ecologicalPlanSaved = true;
      return jsonResponse({ ok: true });
    }
    if (method === "POST" && path === `/api/school-clinic/children/${CHILD_ID}/reports`) {
      return jsonResponse({
        report: { id: REPORT_ID, documentReady: true, documentFileName: "דוח.docx" },
      }, 201);
    }
    if (method === "GET" && path === `/api/school-clinic/children/${CHILD_ID}/reports/${REPORT_ID}/docx`) {
      return jsonResponse({ signedUrl: "https://qa.test/signed/report.docx", fileName: "דוח.docx" });
    }
    if (method === "GET" && path.endsWith(`/ieps/${IEP_ID}/docx`)) {
      return docxResponse("תל״א ארגונית", options.corruptDocx);
    }
    if (method === "GET" && path.endsWith(`/plan-documents/${PLAN_ID}/docx`)) {
      return docxResponse("תוכנית ארגונית", options.corruptDocx);
    }
    if (method === "GET" && path.includes(`/ecological/${ECO_ID}/docx`)) {
      return docxResponse("תל״א אקולוגית", options.corruptDocx);
    }
    throw new Error(`Unexpected deterministic request ${method} ${path}`);
  });

  const session = {
    journal,
    recorder: new QaRunRecorder(records),
    therapist: { userId: "10101010-1010-4101-8101-101010101010", accessToken: "deterministic-token" },
    async provisionAnonymousQaTherapist() {
      throw new Error("Not used by organization flow tests");
    },
    async recordChild(id: string, organization = false) {
      const list = organization ? journal.organizationChildIds : journal.privateChildIds;
      if (!list.includes(id)) list.push(id);
    },
    async recordOrganization(id: string) {
      if (!journal.organizationIds.includes(id)) journal.organizationIds.push(id);
    },
    async recordOrganizationTeamMember(userId: string, profileId = userId) {
      if (!journal.authUserIds.includes(userId)) journal.authUserIds.push(userId);
      if (!journal.profileIds.includes(profileId)) journal.profileIds.push(profileId);
    },
    async recordDatabaseRow(table: string, id: string) {
      if (!journal.databaseRows.some((row) => row.table === table && row.id === id)) {
        journal.databaseRows.push({ table, id });
      }
    },
    async recordStorageObject(bucket: "child-documents" | "school-clinic-documents", path: string) {
      if (!journal.storageObjects.some((row) => row.bucket === bucket && row.path === path)) {
        journal.storageObjects.push({ bucket, path });
      }
    },
    async cleanup() {},
  } satisfies QaAgentSession;
  const members = Object.fromEntries(
    Object.entries(TEAM_IDS).map(([role, id]) => [role, { userId: id, profileId: id }]),
  ) as Record<QaOrganizationPrincipal, { userId: string; profileId: string }>;
  const driver: QaOrganizationFlowDriver = {
    mode: "deterministic",
    async provisionOrganization(input) {
      await input.recordOrganization(ORG_ID);
      await input.recordOrganization(FOREIGN_ORG_ID);
      for (const member of Object.values(members)) {
        await input.recordTeamMember(member.userId, member.profileId);
      }
      return { organizationId: ORG_ID, foreignOrganizationId: FOREIGN_ORG_ID, members };
    },
    request,
    async downloadSignedUrl() {
      return docxResponse("סיכום טיפול");
    },
    async readStorageObject() {
      return reportBytes;
    },
    async readClinicalProfileContent(profileId) {
      return { ...storedProfiles.get(profileId) };
    },
    async writeClinicalProfileContent(profileId, content) {
      storedProfiles.set(profileId, content);
    },
  };
  return { session, driver, fixtures: expected, request, recordOrganization, recordTeamMember };
}

describe("runOrganizationWorkspaceQaFlows", () => {
  it("confirms organization access, clinical and kindergarten flows, plans, and stored DOCX", async () => {
    const harness = createHarness();
    const result = await runOrganizationWorkspaceQaFlows(harness);

    const childCreateRequest = harness.request.mock.calls
      .map(([request]) => request)
      .find((request) => request.method === "POST" && request.path === "/api/school-clinic/children");
    expect(asRecord(childCreateRequest?.body).className).toBe("קבוצת בדיקה");
    expect(asRecord(childCreateRequest?.body).assignments).toEqual([
      {
        therapistId: TEAM_IDS.assignedTherapist,
        role: "מובילה",
        startDate: "2026-05-01",
      },
      {
        therapistId: TEAM_IDS.kindergartenTeacher,
        role: "מטפלת נוספת",
        startDate: "2026-05-01",
      },
    ]);
    const settingsRequest = harness.request.mock.calls
      .map(([request]) => request)
      .find((request) => request.method === "PUT" && request.path === "/api/school-clinic/educational-settings");
    expect(asRecord(settingsRequest?.body).enabledSettingTypes).toEqual([
      "mainstream_personal_eligibility",
      "special_ed_kindergarten",
    ]);
    const iepRequest = harness.request.mock.calls
      .map(([request]) => request)
      .find((request) => request.method === "POST" && request.path === `/api/school-clinic/children/${CHILD_ID}/ieps`);
    expect(asRecord(iepRequest?.body).sourceProfileId).toBe(PROFILE_ID);
    const iepContent = asRecord(asRecord(iepRequest?.body).content);
    expect(iepContent.goals).toEqual([{ description: "מטרה תפקודית", category: "תפקוד" }]);
    const planDocumentRequest = harness.request.mock.calls
      .map(([request]) => request)
      .find((request) => request.method === "POST" && request.path === `/api/school-clinic/children/${CHILD_ID}/plan-documents`);
    expect(asRecord(planDocumentRequest?.body).expectedVersion).toBe(0);
    const planContent = asRecord(asRecord(planDocumentRequest?.body).content);
    const repeatSections = asRecord(planContent.repeatSections);
    const tachiGoals = Array.isArray(repeatSections.tachi_goals) ? repeatSections.tachi_goals : [];
    expect(tachiGoals).toHaveLength(1);
    expect(asRecord(asRecord(tachiGoals[0]).values).goal_responsible_person_id).toBe(TEAM_IDS.kindergartenTeacher);
    expect(asRecord(tachiGoals[0]).objectives).toHaveLength(3);
    const ecologicalConfigurationRequest = harness.request.mock.calls
      .map(([request]) => request)
      .find((request) => request.method === "POST" && asRecord(request.body).action === "configuration");
    expect(ecologicalConfigurationRequest?.path).toContain("schoolYear=2026-2027");
    expect(asRecord(ecologicalConfigurationRequest?.body).environments).toEqual([
      { id: "env_qa", label: "חצר QA" },
    ]);
    const ecologicalWrites = harness.request.mock.calls
      .map(([request]) => request)
      .filter((request) => request.method === "POST"
        && request.path.includes(`/api/school-clinic/children/${CHILD_ID}/ecological?`))
      .map((request) => asRecord(request.body))
      .filter((body) => body.action === "draft" || body.action === "plan");
    expect(ecologicalWrites).toHaveLength(3);
    expect(ecologicalWrites.every((body) =>
      Array.isArray(body.sourceIds) && body.sourceIds[0] === ECO_CONTRIBUTION_ID,
    )).toBe(true);
    expect(ecologicalWrites.filter((body) => body.action === "plan")
      .every((body) => body.configVersion === 1)).toBe(true);
    const reportRequest = harness.request.mock.calls
      .map(([request]) => request)
      .find((request) => request.method === "POST" && request.path === `/api/school-clinic/children/${CHILD_ID}/reports`);
    expect(asRecord(reportRequest?.body)).toEqual({ type: "summary" });
    expect(result.organizationId).toBe(ORG_ID);
    expect(result.childId).toBe(CHILD_ID);
    expect(result.verifiedFileFlows).toBe(4);
    expect(result.recordedSteps).toBe(32);
    expect(result.journal.actions.length).toBe(result.recordedSteps);
    expect(result.journal.actions.every((action) => action.status === "confirmed")).toBe(true);
    expect(result.journal.organizationIds).toEqual(expect.arrayContaining([ORG_ID, FOREIGN_ORG_ID]));
    expect(result.journal.organizationChildIds).toContain(CHILD_ID);
    expect(result.journal.authUserIds).toEqual(expect.arrayContaining(Object.values(TEAM_IDS)));
    expect(result.journal.profileIds).toEqual(expect.arrayContaining(Object.values(TEAM_IDS)));
    expect(result.journal.databaseRows).toEqual(expect.arrayContaining([
      { table: "organization_classes", id: CLASS_ID },
      { table: "school_clinic_child_profiles", id: PROFILE_ID },
      { table: "school_clinic_child_profiles", id: KINDERGARTEN_PROFILE_ID },
      { table: "school_clinic_ieps", id: IEP_ID },
      { table: "organization_plan_documents", id: PLAN_ID },
      { table: "organization_ecological_plans", id: ECO_ID },
      { table: "school_clinic_reports", id: REPORT_ID },
    ]));
    expect(result.journal.storageObjects).toContainEqual({
      bucket: "school-clinic-documents",
      path: `${ORG_ID}/${CHILD_ID}/reports/${REPORT_ID}.docx`,
    });
    expect(harness.recordOrganization).not.toHaveBeenCalled();
    expect(harness.recordTeamMember).not.toHaveBeenCalled();
  });

  it("fails explicitly if unassigned staff can open the organization child", async () => {
    const harness = createHarness({ allowUnassigned: true });
    await expect(runOrganizationWorkspaceQaFlows(harness)).rejects.toThrow(/לא נחסם/);
    expect(harness.session.journal.actions.some((action) =>
      action.action === "חסימת איש צוות שאינו משויך" && action.status === "failed")).toBe(true);
  });

  it("fails explicitly if a user in another organization can open the child", async () => {
    const harness = createHarness({ allowForeignOrganization: true });
    await expect(runOrganizationWorkspaceQaFlows(harness)).rejects.toThrow(/ארגון האחר לא נחסם/);
    expect(harness.session.journal.actions.some((action) =>
      action.action === "חסימת גישה מארגון אחר" && action.status === "failed")).toBe(true);
  });

  it("fails explicitly if a kindergarten response exposes diagnosis data", async () => {
    const harness = createHarness({ leakKindergartenDiagnosis: true });
    await expect(runOrganizationWorkspaceQaFlows(harness)).rejects.toThrow(/אבחנה רפואית/);
    expect(harness.session.journal.actions.some((action) =>
      action.action === "הסרת אבחנה רפואית מפרופיל גננת" && action.status === "failed")).toBe(true);
  });

  it("fails explicitly when an organization DOCX is corrupt or contains an invalid marker", async () => {
    const harness = createHarness({ corruptDocx: true });
    await expect(runOrganizationWorkspaceQaFlows(harness)).rejects.toThrow();
    expect(harness.session.journal.actions.some((action) =>
      action.action === "בדיקת מסמך תל״א ארגונית DOCX" && action.status === "failed")).toBe(true);
  });

  it("fails the privacy canary on a medical-condition leak and restores the profile", async () => {
    const harness = createHarness({ leakMedicalCondition: true });
    await expect(runOrganizationWorkspaceQaFlows(harness)).rejects.toThrow(/מצב רפואי/);
    expect(harness.session.journal.actions.at(-1)).toMatchObject({
      action: "קנרית פרטיות: תיק הגננת ללא ערכי אבחנה",
      status: "failed",
    });
    const restored = await harness.driver.readClinicalProfileContent(KINDERGARTEN_PROFILE_ID);
    expect(JSON.stringify(restored)).not.toContain("QA_CANARY");
  });

  it.each([
    [{ blockTeacherReports: true }, /התקבל HTTP 403/],
    [{ leakReportDiagnosis: true }, /כלל ערך אבחנה/],
  ])("fails the teacher report step (%o)", async (options, message) => {
    const harness = createHarness(options);
    await expect(runOrganizationWorkspaceQaFlows(harness)).rejects.toThrow(message);
    expect(harness.session.journal.actions.at(-1)).toMatchObject({
      action: "קנרית פרטיות: סיכום טיפול ועדכון להורים לגננת",
      status: "failed",
    });
    const restored = await harness.driver.readClinicalProfileContent(KINDERGARTEN_PROFILE_ID);
    expect(JSON.stringify(restored)).not.toContain("QA_CANARY");
  });

  it("journals the teacher session, report and stored document for cleanup", async () => {
    const harness = createHarness();
    const result = await runOrganizationWorkspaceQaFlows(harness);
    expect(result.journal.databaseRows).toEqual(expect.arrayContaining([
      { table: "school_clinic_sessions", id: TEACHER_SESSION_ID },
      { table: "school_clinic_reports", id: TEACHER_REPORT_ID },
    ]));
    expect(result.journal.storageObjects).toContainEqual({
      bucket: "school-clinic-documents",
      path: `${ORG_ID}/${CHILD_ID}/reports/${TEACHER_REPORT_ID}.docx`,
    });
  });
});
