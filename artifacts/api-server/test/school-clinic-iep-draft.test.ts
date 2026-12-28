import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AiGenerationError } from "../src/lib/ai-failure-alerts";
import { getLibraryProfessionQuestionnaire } from "../src/routes/smart-content/library";

vi.mock("../src/lib/ai-usage-caps", () => ({
  enforceAiUsageCap: async () => true,
}));

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  callOpenAIWithRetry: vi.fn(),
  sendOrganizationIepSavedEmail: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  getOpenAIFastModel: () => "gpt-6-luna",
  getOpenAIQualityModel: () => "gpt-6.1-sol",
}));

vi.mock("../src/routes/smart-content/engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/routes/smart-content/engine")>();
  return {
    ...actual,
    buildSystemPrompt: () => "organization-safe system prompt",
    callOpenAIWithRetry: mocks.callOpenAIWithRetry,
  };
});
vi.mock("../src/lib/organization-iep-email", () => ({
  sendOrganizationIepSavedEmail: mocks.sendOrganizationIepSavedEmail,
}));

import schoolClinicRouter from "../src/routes/school-clinic";

type Row = Record<string, any>;

const organizationId = "org-school";
const otherOrganizationId = "org-private";
const childId = "child-school";
const otherChildId = "child-private";
const selectedProfileId = "00000000-0000-4000-8000-000000000099";
const currentChild = {
  id: childId,
  organization_id: organizationId,
  name: "שם ילד ארגוני",
  age: 8,
  class_name: "ב׳2",
  status: "פעיל",
};
const rows: Record<string, Row[]> = {
  organizations: [
    { id: organizationId, name: "מרכז ארגוני", type: "clinic", join_code: "SCHOOL123" },
    { id: otherOrganizationId, name: "ארגון אחר", type: "clinic", join_code: "OTHER123" },
  ],
  school_clinic_children: [
    currentChild,
    {
      id: otherChildId,
      organization_id: otherOrganizationId,
      name: "PRIVATE_CHILD_DATA_DO_NOT_USE",
      age: 9,
      class_name: "ג׳1",
      status: "פעיל",
    },
  ],
  school_clinic_child_assignments: [
    {
      id: "assignment-1",
      organization_id: organizationId,
      child_id: childId,
      therapist_id: "therapist-assigned",
      role: "מובילה",
      status: "פעילה",
    },
    {
      id: "assignment-2",
      organization_id: organizationId,
      child_id: childId,
      therapist_id: "therapist-coassigned",
      role: "מטפלת נוספת",
      status: "פעילה",
    },
  ],
  school_clinic_child_profiles: [
    {
      id: selectedProfileId,
      organization_id: organizationId,
      child_id: childId,
      therapist_id: "therapist-assigned",
      profession: "ריפוי בעיסוק",
      content: {
        diagnosis: "",
        background: "תפקוד בתחום העצמאות במעברים",
        answers: { ot_transitions: ["מתקשה במעבר בין פעילויות"] },
        notes: {},
        strengths: "מגיב/ה היטב לתמיכה חזותית",
        adaptations: "לוח חזותי",
      },
    },
  ],
  school_clinic_goals: [
    {
      organization_id: organizationId,
      child_id: childId,
      title: "בקשת עזרה",
      progress: 45,
      category: "תקשורת",
      shared: true,
      created_at: "2026-09-01",
    },
    {
      organization_id: otherOrganizationId,
      child_id: otherChildId,
      title: "PRIVATE_GOAL_DO_NOT_USE",
      progress: 5,
      category: "פרטי",
      shared: false,
      created_at: "2026-09-01",
    },
  ],
  school_clinic_sessions: [
    {
      organization_id: organizationId,
      child_id: childId,
      session_date: "2026-09-20",
      session_type: "ריפוי בעיסוק",
      note: "מתרגל/ת רצף של שלוש פעולות",
      therapist_id: "therapist-assigned",
    },
    {
      organization_id: organizationId,
      child_id: childId,
      session_date: "2026-09-19",
      session_type: "ריפוי בעיסוק",
      note: "SESSION_FROM_COWORKER_DO_NOT_USE",
      therapist_id: "therapist-coassigned",
    },
    {
      organization_id: otherOrganizationId,
      child_id: otherChildId,
      session_date: "2026-09-20",
      session_type: "פרטי",
      note: "PRIVATE_SESSION_DO_NOT_USE",
    },
  ],
  school_clinic_notes: [
    {
      organization_id: organizationId,
      child_id: childId,
      author_id: "therapist-assigned",
      body: "נדרש תיווך חזותי במעבר בין פעילויות",
      created_at: "2026-09-21",
    },
    {
      organization_id: organizationId,
      child_id: childId,
      author_id: "therapist-coassigned",
      body: "NOTE_FROM_COWORKER_DO_NOT_USE",
      created_at: "2026-09-20",
    },
    {
      organization_id: otherOrganizationId,
      child_id: otherChildId,
      body: "PRIVATE_NOTE_DO_NOT_USE",
      created_at: "2026-09-21",
    },
  ],
  school_clinic_observations: [
    {
      organization_id: organizationId,
      child_id: childId,
      location: "כיתה",
      observation_date: "2026-09-22",
      observation_time: "10:00",
      description: "השתתפות טובה בפעילות מובנית",
      created_at: "2026-09-22",
    },
    {
      organization_id: otherOrganizationId,
      child_id: otherChildId,
      location: "בית",
      observation_date: "2026-09-22",
      observation_time: "10:00",
      description: "PRIVATE_OBSERVATION_DO_NOT_USE",
      created_at: "2026-09-22",
    },
  ],
  school_clinic_ieps: [
    {
      organization_id: organizationId,
      child_id: childId,
      is_active: true,
      school_year: "2025–2026",
      period: "end",
      content: { summary: "השתתפות טובה עם לוח חזותי" },
    },
  ],
  // These deliberately contain sentinels. The organization draft endpoint
  // must not query the private-patient data model or file records.
  children: [{ id: "private-child-row", name: "PRIVATE_PATIENT_DO_NOT_USE" }],
  ai_reports: [{ child_id: "private-child-row", content: "PRIVATE_REPORT_DO_NOT_USE" }],
  child_files: [{ child_id: "private-child-row", path: "PRIVATE_FILE_DO_NOT_USE" }],
};
const initialIepRows = structuredClone(rows.school_clinic_ieps);

const memberships = [
  { organization_id: organizationId, user_id: "therapist-assigned", organization_role: "therapist", status: "approved" },
  { organization_id: organizationId, user_id: "therapist-unassigned", organization_role: "therapist", status: "approved" },
  { organization_id: organizationId, user_id: "organization-manager", organization_role: "manager", status: "approved" },
];

let currentUserId = "therapist-assigned";
let tableReads: string[] = [];
let queryLog: Array<{ table: string; filters: Array<[string, unknown]>; operation: string }> = [];
let rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];

function currentProfile() {
  const membership = memberships.find((item) => item.user_id === currentUserId);
  return membership
    ? {
        id: currentUserId,
        full_name: currentUserId === "therapist-assigned" ? "מטפלת מובילה" : "מטפל/ת",
        email: "therapist@example.test",
        profession: "ריפוי בעיסוק",
        organization_id: organizationId,
        organization_role: membership.organization_role,
        is_admin: false,
      }
    : null;
}

function queryFor(table: string) {
  tableReads.push(table);
  let selectedColumns = "*";
  let operation = "select";
  const filters: Array<[string, unknown]> = [];
  const inFilters: Array<[string, unknown[]]> = [];
  const logEntry = { table, filters, operation };
  queryLog.push(logEntry);

  function matchingRows() {
    let found = rows[table] ?? [];
    if (table === "profiles") found = currentProfile() ? [currentProfile()!] : [];
    if (table === "organization_memberships") found = memberships;
    found = found.filter((row) =>
      filters.every(([key, value]) => row[key] === value)
      && inFilters.every(([key, values]) => values.includes(row[key])),
    );
    if (selectedColumns !== "*") {
      const selected = selectedColumns.split(",").map((column) => column.trim());
      found = found.map((row) =>
        Object.fromEntries(selected.map((column) => [column, row[column]])),
      );
    }
    return found;
  }

  function resolve(single: boolean) {
    if (logEntry.operation === "update") {
      const matched = (rows[table] ?? []).filter((row) =>
        filters.every(([key, value]) => row[key] === value)
        && inFilters.every(([key, values]) => values.includes(row[key])),
      );
      matched.forEach((row) => Object.assign(row, updatePayload));
    }
    const found = matchingRows();
    return { data: single ? found[0] ?? null : found, error: null };
  }

  let updatePayload: Record<string, unknown> = {};
  const builder: any = {
    select(columns = "*") {
      selectedColumns = columns;
      return builder;
    },
    eq(key: string, value: unknown) {
      filters.push([key, value]);
      return builder;
    },
    in(key: string, values: unknown[]) {
      inFilters.push([key, values]);
      return builder;
    },
    order() {
      return builder;
    },
    limit() {
      return builder;
    },
    update(value: Record<string, unknown>) {
      updatePayload = value;
      logEntry.operation = "update";
      return builder;
    },
    insert() {
      logEntry.operation = "insert";
      return builder;
    },
    delete() {
      logEntry.operation = "delete";
      return builder;
    },
    single: async () => resolve(true),
    maybeSingle: async () => resolve(true),
    then(onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) {
      return Promise.resolve(resolve(false)).then(onFulfilled, onRejected);
    },
  };
  return builder;
}

async function withServer(
  callback: (baseUrl: string) => Promise<void>,
  userId = "therapist-assigned",
) {
  currentUserId = userId;
  rows.school_clinic_ieps = structuredClone(initialIepRows);
  tableReads = [];
  queryLog = [];
  rpcCalls = [];
  mocks.sendOrganizationIepSavedEmail.mockReset();
  mocks.sendOrganizationIepSavedEmail.mockResolvedValue(true);
  process.env.VITE_SUPABASE_URL = "https://supabase.test";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
  mocks.createClient.mockImplementation((_url: string, key: string) => {
    if (key === "anon-key") {
      return {
        auth: {
          getUser: async () => ({
            data: {
              user: {
                id: currentUserId,
                email: currentUserId === "therapist-assigned"
                  ? "account-therapist@example.test"
                  : `${currentUserId}@example.test`,
              },
            },
            error: null,
          }),
        },
      };
    }
    return {
      from: (table: string) => queryFor(table),
      rpc: (name: string, args: Record<string, unknown>) => {
        const logEntry = {
          table: `rpc:${name}`,
          filters: [] as Array<[string, unknown]>,
          operation: "rpc",
        };
        tableReads.push(logEntry.table);
        queryLog.push(logEntry);
        rpcCalls.push({ name, args });
        if (name === "create_school_clinic_iep") {
          rows.school_clinic_ieps = rows.school_clinic_ieps.map((iep) => ({ ...iep, is_active: false }));
          const inserted = {
            id: "saved-organization-iep",
            organization_id: args.p_organization_id,
            child_id: args.p_child_id,
            school_year: args.p_school_year,
            period: args.p_period,
            content: args.p_content,
            is_active: true,
            created_by: args.p_created_by,
            created_at: "2026-10-13T10:00:00.000Z",
            updated_at: "2026-10-13T10:00:00.000Z",
            source_profile_id: args.p_source_profile_id,
            source_therapist_id: args.p_source_therapist_id,
            source_therapist_name: args.p_source_therapist_name,
            source_profession: args.p_source_profession,
          };
          rows.school_clinic_ieps.push(inserted);
          return Promise.resolve({ data: [inserted], error: null });
        }
        return Promise.resolve({ data: null, error: null });
      },
    };
  });

  const app = express();
  app.use(express.json());
  app.use(schoolClinicRouter);
  const server = app.listen(0);
  try {
    const address = server.address() as { port: number };
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function requestDraft(baseUrl: string, organizationHeader = organizationId) {
  return fetch(`${baseUrl}/school-clinic/children/${childId}/iep-draft`, {
    method: "POST",
    headers: {
      Authorization: "Bearer test-token",
      "Content-Type": "application/json",
      "x-organization-id": organizationHeader,
    },
    body: JSON.stringify({
      profileId: selectedProfileId,
      schoolYear: "2026–2027",
      period: "beginning",
    }),
  });
}

async function requestBackgroundDraft(baseUrl: string) {
  return fetch(`${baseUrl}/school-clinic/children/${childId}/ieps/draft`, {
    method: "POST",
    headers: {
      Authorization: "Bearer test-token",
      "Content-Type": "application/json",
      "x-organization-id": organizationId,
    },
    body: JSON.stringify({
      profileId: selectedProfileId,
      schoolYear: "2026–2027",
      period: "beginning",
    }),
  });
}

async function requestCreateIep(baseUrl: string, sourceProfileId?: string) {
  return fetch(`${baseUrl}/school-clinic/children/${childId}/ieps`, {
    method: "POST",
    headers: {
      Authorization: "Bearer test-token",
      "Content-Type": "application/json",
      "x-organization-id": organizationId,
    },
    body: JSON.stringify({
      schoolYear: "2026–2027",
      period: "beginning",
      content: { summary: "טיוטה שנערכה ואושרה" },
      ...(sourceProfileId ? { sourceProfileId } : {}),
    }),
  });
}

async function requestWorkspace(baseUrl: string) {
  return fetch(`${baseUrl}/school-clinic/workspace?child_id=${childId}`, {
    headers: {
      Authorization: "Bearer test-token",
      "x-organization-id": organizationId,
    },
  });
}

const generatedIep = {
  summary: "טיוטת תוכנית ארגונית",
  strengths_and_successes: ["יוזמה בפעילות מובנית"],
  present_level: "נדרש תיווך במעברים",
  goals: [{
    description: "יבקש/תבקש עזרה בפעילות מובנית בארבע מתוך חמש הזדמנויות",
    category: "תקשורת",
    indicators: "4 מתוך 5 הזדמנויות",
    strategies: "רמז חזותי והשהיה",
    timeline: "עד אמצע השנה",
  }],
  recommendations: "להמשיך בתיווך חזותי",
  parent_recommendations: "לתרגל בחירה בין שתי אפשרויות",
};

beforeEach(() => {
  mocks.callOpenAIWithRetry.mockReset();
  mocks.callOpenAIWithRetry.mockResolvedValue(generatedIep);
  mocks.createClient.mockReset();
});


describe("organization IEP AI draft privacy and authorization", () => {
  it("rejects an incomplete selected-domain profile before enqueueing or calling AI", async () => {
    const selected = getLibraryProfessionQuestionnaire("ריפוי בעיסוק").categories.slice(0, 2);
    const profileRow = rows.school_clinic_child_profiles[0];
    const originalContent = structuredClone(profileRow.content);
    profileRow.content = {
      diagnosis: "",
      diagnosisStatus: "none",
      background: "רקע קיים",
      selectedDomainIds: selected.map((domain) => domain.id),
      answers: {
        [selected[0].questions[0].id]: [selected[0].questions[0].options[0]],
      },
      notes: {},
      strengths: "",
      adaptations: "",
    };
    try {
      await withServer(async (baseUrl) => {
        const response = await requestBackgroundDraft(baseUrl);
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({
          code: "organization_profile_incomplete",
        });
        expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
      });
    } finally {
      profileRow.content = originalContent;
    }
  });

  it("rejects an invalid organizational child age before enqueueing or calling AI", async () => {
    const child = rows.school_clinic_children[0];
    const originalAge = child.age;
    child.age = 121;
    try {
      await withServer(async (baseUrl) => {
        const response = await requestBackgroundDraft(baseUrl);
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({
          code: "organization_profile_incomplete",
        });
        expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
      });
    } finally {
      child.age = originalAge;
    }
  });

  it("sends selected-domain expansions and question notes without internal markers", async () => {
    const questionnaire = getLibraryProfessionQuestionnaire("ריפוי בעיסוק");
    const selected = questionnaire.categories[0];
    const unselected = questionnaire.categories[1];
    const question = selected.questions[0];
    const unselectedQuestion = unselected.questions[0];
    const profileRow = rows.school_clinic_child_profiles[0];
    const originalContent = structuredClone(profileRow.content);
    const clinicalNote = "נדרשת השהיה קצרה לפני מעבר לפעילות הבאה.";
    profileRow.content = {
      diagnosis: "קשב וריכוז",
      diagnosisStatus: "in_evaluation",
      selectedDomainIds: [selected.id],
      background: "רקע תפקודי",
      answers: {
        [question.id]: [question.options[0]],
        [unselectedQuestion.id]: [unselectedQuestion.options[0]],
      },
      notes: {
        [selected.id]: [
          "הרחבה קלינית לתחום שנבחר.",
          `[question-note:${question.id}]`,
          `שאלה: ${question.text}`,
          clinicalNote,
          "[/question-note]",
        ].join("\n"),
        [unselected.id]: "הערה בתחום שלא נבחר",
      },
      strengths: "מתמיד/ה",
      adaptations: "רמז חזותי",
    };
    try {
      await withServer(async (baseUrl) => {
        const response = await requestDraft(baseUrl);
        const body = await response.json();
      const systemPrompt = String(mocks.callOpenAIWithRetry.mock.calls[0]?.[0] || "");
        const prompt = String(mocks.callOpenAIWithRetry.mock.calls[0]?.[1] || "");
        expect(response.status).toBe(200);
        expect(body.draft.summary).toBe(generatedIep.summary);
        expect(prompt).toContain(question.text);
        expect(prompt).toContain(question.options[0]);
        expect(prompt).toContain("הרחבה קלינית לתחום שנבחר");
        expect(prompt).toContain(clinicalNote);
        expect(prompt).not.toContain(unselectedQuestion.text);
        expect(prompt).not.toContain("הערה בתחום שלא נבחר");
        expect(prompt).not.toContain("[question-note:");
        expect(prompt).not.toContain(selected.id);
        expect(prompt).not.toContain(question.id);
      });
    } finally {
      profileRow.content = originalContent;
    }
  });

  it("uses only the assigned child's organization records and returns an unsaved editable draft", async () => {
    await withServer(async (baseUrl) => {
      const response = await requestDraft(baseUrl);
      const body = await response.json();
      const [systemPrompt, prompt, config, expectedType, redaction, retry] = mocks.callOpenAIWithRetry.mock.calls[0];
      const clinicalQueries = queryLog.filter((query) => query.table.startsWith("school_clinic_"));

      expect(response.status).toBe(200);
      expect(body.draft).toEqual({
        ...generatedIep,
        strengths_and_successes: "יוזמה בפעילות מובנית",
      });
      expect(mocks.sendOrganizationIepSavedEmail).not.toHaveBeenCalled();
      expect(rows.school_clinic_ieps).toHaveLength(initialIepRows.length);
      expect(prompt).toContain("מתרגל/ת רצף של שלוש פעולות");
      expect(prompt).toContain("נדרש תיווך חזותי במעבר בין פעילויות");
      expect(prompt).toContain("מגיב/ה היטב לתמיכה חזותית");
      expect(prompt).toContain("selectedProfessionalProfile");
      expect(systemPrompt).toContain("מטרה חדשה או כותרת מטרה מנוסחת מחדש משתמשת בשם פעולה כללי");
      expect(systemPrompt).toContain("כל indicator/יעד מתאר פעולה נצפית בעתיד");
      expect(prompt).not.toContain(currentChild.name);
      expect(prompt).not.toContain("PRIVATE_");
      expect(prompt).not.toContain("SESSION_FROM_COWORKER_DO_NOT_USE");
      expect(prompt).not.toContain("NOTE_FROM_COWORKER_DO_NOT_USE");
      expect(expectedType).toBe("initial_iep");
      expect(mocks.callOpenAIWithRetry.mock.calls[0]?.[2]).toMatchObject({
        model: "gpt-6.1-sol",
        maxTokens: 8000,
      });
      expect(config.responseFormat).toMatchObject({
        type: "json_schema",
        json_schema: {
          name: "organization_iep_draft",
          strict: true,
          schema: {
            additionalProperties: false,
            required: [
              "summary",
              "strengths_and_successes",
              "present_level",
              "goals",
              "recommendations",
              "parent_recommendations",
            ],
          },
        },
      });
      expect(redaction).toEqual({ patientName: currentChild.name });
      expect(retry.usageContext).toEqual({
        therapistId: "therapist-assigned",
        childId,
        taskType: "organization_iep_draft",
      });
      expect(tableReads).not.toContain("children");
      expect(tableReads).not.toContain("ai_reports");
      expect(tableReads).not.toContain("child_files");
      expect(clinicalQueries.length).toBeGreaterThan(0);
      for (const query of clinicalQueries) {
        expect(query.filters).toContainEqual(["organization_id", organizationId]);
        if (query.table === "school_clinic_children") {
          expect(query.filters).toContainEqual(["id", childId]);
        } else if (query.table !== "school_clinic_child_assignments") {
          expect(query.filters).toContainEqual(["child_id", childId]);
        }
        if (query.table === "school_clinic_sessions") {
          expect(query.filters).toContainEqual(["therapist_id", "therapist-assigned"]);
        }
        if (query.table === "school_clinic_notes") {
          expect(query.filters).toContainEqual(["author_id", "therapist-assigned"]);
        }
      }
      expect(queryLog.every((query) => query.operation === "select")).toBe(true);
    });
  });

  it("returns a server error for provider failure instead of a client-validation error", async () => {
    await withServer(async (baseUrl) => {
      mocks.callOpenAIWithRetry.mockRejectedValueOnce(
        new AiGenerationError({ statusCode: 503, errorCode: "ai_timeout" }),
      );
      const response = await requestDraft(baseUrl);
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ code: "ai_timeout" });
    });
  });

  it("records only technical IDs for organization parent-conversation AI usage", async () => {
    await withServer(async (baseUrl) => {
      mocks.callOpenAIWithRetry.mockResolvedValueOnce({ draft: "טיוטה לבדיקה" });
      const response = await fetch(
        `${baseUrl}/school-clinic/children/${childId}/parent-conversation/draft`,
        {
          method: "POST",
          headers: {
            Authorization: "Bearer test-token",
            "Content-Type": "application/json",
            "x-organization-id": organizationId,
          },
          body: JSON.stringify({ notes: "סיכום שיחה לצורך בדיקה", method: "phone" }),
        },
      );

      expect(response.status, await response.clone().text()).toBe(200);
      const retry = mocks.callOpenAIWithRetry.mock.calls[0]?.[5];
      expect(retry.usageContext).toEqual({
        therapistId: "therapist-assigned",
        childId,
        taskType: "organization_parent_conversation_draft",
      });
      expect(Object.keys(retry.usageContext).sort()).toEqual([
        "childId",
        "taskType",
        "therapistId",
      ]);
    });
  });

  it("returns a server error for organization parent-conversation provider failures", async () => {
    await withServer(async (baseUrl) => {
      mocks.callOpenAIWithRetry.mockRejectedValueOnce(
        new AiGenerationError({ statusCode: 502, errorCode: "invalid_model_output" }),
      );
      const response = await fetch(
        `${baseUrl}/school-clinic/children/${childId}/parent-conversation/draft`,
        {
          method: "POST",
          headers: {
            Authorization: "Bearer test-token",
            "Content-Type": "application/json",
            "x-organization-id": organizationId,
          },
          body: JSON.stringify({ notes: "סיכום שיחה לצורך בדיקה", method: "phone" }),
        },
      );
      expect(response.status).toBe(502);
      expect(await response.json()).toMatchObject({ code: "invalid_model_output" });
    });
  });

  it("saves source-profile metadata and returns it again after an authorized workspace reload", async () => {
    await withServer(async (baseUrl) => {
      const saveResponse = await requestCreateIep(baseUrl, selectedProfileId);
      const saved = await saveResponse.json();
      expect(saveResponse.status).toBe(201);
      expect(rpcCalls).toHaveLength(1);
      expect(rpcCalls[0]).toMatchObject({
        name: "create_school_clinic_iep",
        args: {
          p_source_profile_id: selectedProfileId,
          p_source_therapist_id: "therapist-assigned",
          p_source_therapist_name: "מטפלת מובילה",
          p_source_profession: "ריפוי בעיסוק",
        },
      });
      expect(saved.iep.sourceProfile).toEqual({
        profileId: selectedProfileId,
        therapistId: "therapist-assigned",
        therapistName: "מטפלת מובילה",
        profession: "ריפוי בעיסוק",
      });
      expect(saved.iep.sourceProfile).not.toHaveProperty("content");

      const reloadResponse = await requestWorkspace(baseUrl);
      const workspace = await reloadResponse.json();
      expect(reloadResponse.status).toBe(200);
      expect(workspace.ieps).toContainEqual(expect.objectContaining({
        id: "saved-organization-iep",
        childId,
        sourceProfile: saved.iep.sourceProfile,
      }));
    });
  });

  it("emails only the authenticated account after saving or updating an organization IEP", async () => {
    await withServer(async (baseUrl) => {
      const draftResponse = await requestDraft(baseUrl);
      expect(draftResponse.status).toBe(200);
      expect(mocks.sendOrganizationIepSavedEmail).not.toHaveBeenCalled();
      expect(rows.school_clinic_ieps).toHaveLength(initialIepRows.length);

      const saveResponse = await requestCreateIep(baseUrl, selectedProfileId);
      const saved = await saveResponse.json();
      expect(saveResponse.status).toBe(201);
      expect(saved.emailSent).toBe(true);
      expect(saved).not.toHaveProperty("emailWarning");
      expect(mocks.sendOrganizationIepSavedEmail).toHaveBeenCalledTimes(1);
      expect(mocks.sendOrganizationIepSavedEmail).toHaveBeenNthCalledWith(1, {
        iepId: "saved-organization-iep",
        updatedAt: "2026-10-13T10:00:00.000Z",
        recipientEmail: "account-therapist@example.test",
        recipientUserId: "therapist-assigned",
      });
      expect(mocks.sendOrganizationIepSavedEmail).not.toHaveBeenCalledWith(
        expect.objectContaining({ recipientEmail: "therapist@example.test" }),
      );
      expect(mocks.sendOrganizationIepSavedEmail).not.toHaveBeenCalledWith(
        expect.objectContaining({ recipientEmail: "two@test" }),
      );

      const updateResponse = await fetch(
        `${baseUrl}/school-clinic/children/${childId}/ieps/saved-organization-iep`,
        {
          method: "PATCH",
          headers: {
            Authorization: "Bearer test-token",
            "Content-Type": "application/json",
            "x-organization-id": organizationId,
          },
          body: JSON.stringify({ content: { summary: "גרסה מעודכנת" } }),
        },
      );
      const updated = await updateResponse.json();
      expect(updateResponse.status).toBe(200);
      expect(updated.emailSent).toBe(true);
      expect(updated.iep.content).toEqual({ summary: "גרסה מעודכנת" });
      expect(mocks.sendOrganizationIepSavedEmail).toHaveBeenCalledTimes(2);
      expect(mocks.sendOrganizationIepSavedEmail).toHaveBeenNthCalledWith(2, {
        iepId: "saved-organization-iep",
        updatedAt: expect.any(String),
        recipientEmail: "account-therapist@example.test",
        recipientUserId: "therapist-assigned",
      });
    });
  });

  it("keeps a saved organization IEP and returns a warning when email delivery fails", async () => {
    await withServer(async (baseUrl) => {
      mocks.sendOrganizationIepSavedEmail.mockRejectedValueOnce(new Error("provider unavailable"));

      const response = await requestCreateIep(baseUrl);
      const body = await response.json();

      expect(response.status).toBe(201);
      expect(body.emailSent).toBe(false);
      expect(body.emailWarning).toBe("התל״א נשמרה, אך לא ניתן היה לשלוח את הודעת המייל.");
      expect(rows.school_clinic_ieps).toContainEqual(
        expect.objectContaining({
          id: "saved-organization-iep",
          content: { summary: "טיוטה שנערכה ואושרה" },
          is_active: true,
        }),
      );
      expect(mocks.sendOrganizationIepSavedEmail).toHaveBeenCalledWith({
        iepId: "saved-organization-iep",
        updatedAt: "2026-10-13T10:00:00.000Z",
        recipientEmail: "account-therapist@example.test",
        recipientUserId: "therapist-assigned",
      });
    });
  });

  it("rejects source profiles whose therapist is no longer assigned to the child", async () => {
    const profile = rows.school_clinic_child_profiles[0];
    const originalTherapistId = profile.therapist_id;
    profile.therapist_id = "therapist-unassigned";
    try {
      await withServer(async (baseUrl) => {
        const response = await requestCreateIep(baseUrl, selectedProfileId);
        expect(response.status).toBe(400);
        expect(rpcCalls).toHaveLength(0);
      });
    } finally {
      profile.therapist_id = originalTherapistId;
    }
  });

  it("does not return saved profile provenance to a therapist without child access", async () => {
    await withServer(async (baseUrl) => {
      rows.school_clinic_ieps = [{
        id: "restricted-iep",
        organization_id: organizationId,
        child_id: childId,
        is_active: true,
        school_year: "2026–2027",
        period: "beginning",
        content: { summary: "תוכן חסוי" },
        source_profile_id: selectedProfileId,
        source_therapist_id: "therapist-assigned",
        source_therapist_name: "מטפלת מובילה",
        source_profession: "ריפוי בעיסוק",
      }];
      const response = await requestWorkspace(baseUrl);
      const body = await response.json();
      expect(response.status).toBe(403);
      expect(JSON.stringify(body)).not.toContain("מטפלת מובילה");
      expect(JSON.stringify(body)).not.toContain("תוכן חסוי");
    }, "therapist-unassigned");
  });

  it("does not use a saved profile without functional detail as an IEP source", async () => {
    const selectedProfile = rows.school_clinic_child_profiles[0];
    const originalContent = selectedProfile.content;
    selectedProfile.content = { ...originalContent, answers: {}, notes: {} };
    try {
      await withServer(async (baseUrl) => {
        const response = await requestDraft(baseUrl);
        expect(response.status).toBe(400);
      });
      expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
    } finally {
      selectedProfile.content = originalContent;
    }
  });

  it("allows an organization manager to draft without a child assignment", async () => {
    await withServer(async (baseUrl) => {
      const response = await requestDraft(baseUrl);
      expect(response.status).toBe(200);
      expect(mocks.callOpenAIWithRetry).toHaveBeenCalledTimes(1);
    }, "organization-manager");
  });

  it("denies an organization therapist without an active child assignment", async () => {
    await withServer(async (baseUrl) => {
      const response = await requestDraft(baseUrl);
      expect(response.status).toBe(404);
      expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
      expect(tableReads).not.toContain("children");
      expect(tableReads).not.toContain("ai_reports");
      expect(tableReads).not.toContain("child_files");
    }, "therapist-unassigned");
  });

  it("rejects a request to switch the draft to an organization the user cannot access", async () => {
    await withServer(async (baseUrl) => {
      const response = await requestDraft(baseUrl, otherOrganizationId);
      expect(response.status).toBe(403);
      expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
      expect(tableReads).not.toContain("school_clinic_children");
    });
  });
});