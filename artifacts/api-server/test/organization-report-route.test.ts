import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  callOpenAI: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("../src/routes/smart-content/engine", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/routes/smart-content/engine")>(),
  callOpenAIWithRetry: mocks.callOpenAI,
}));
vi.mock("../src/lib/ai-usage-caps", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/ai-usage-caps")>(),
  enforceAiUsageCap: async () => true,
}));
vi.mock("../src/lib/organization-document-work", () => ({
  claimOrganizationDocumentWork: async () => async () => {},
}));
vi.mock("../src/lib/organization-report-documents", () => ({
  buildAndStoreOrganizationReportDocument: async () => ({ storagePath: "o/c/reports/r.docx", fileName: "r.docx" }),
  removeOrganizationReportDocument: async () => {},
  signOrganizationReportDocument: async () => "",
}));
vi.mock("../src/lib/organization-document-deliveries", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/organization-document-deliveries")>(),
  enqueueOrganizationDocumentDelivery: async () => null,
}));

import schoolClinicRouter from "../src/routes/school-clinic";

const ORG = "11111111-1111-4111-8111-111111111111";
const CHILD = "22222222-2222-4222-8222-222222222222";
const USER = "33333333-3333-4333-8333-333333333333";
const COLLEAGUE = "44444444-4444-4444-8444-444444444444";

type Row = Record<string, unknown>;

function tables(profession: string, orgRole: string): Record<string, Row[]> {
  const scope = { organization_id: ORG, child_id: CHILD };
  return {
    profiles: [{ id: USER, profession, full_name: "צוות בדיקה", is_admin: false, organization_id: ORG }],
    organization_memberships: [{ user_id: USER, organization_id: ORG, organization_role: orgRole, status: "approved" }],
    organizations: [{ id: ORG, name: "ארגון", type: "school" }],
    school_clinic_children: [{ id: CHILD, organization_id: ORG, name: "ילדבדיקה", age: 5 }],
    school_clinic_child_assignments: [{ id: "a", ...scope, therapist_id: USER, status: "פעילה", role: "מטפלת נוספת" }],
    school_clinic_child_profiles: [{
      ...scope,
      therapist_id: USER,
      content: {
        diagnosis: "CANARY_DIAGNOSIS",
        diagnosisStatus: "confirmed",
        medical_condition: "CANARY_MEDICAL",
        background: "רקע תפקודי",
      },
    }],
    school_clinic_sessions: [
      { id: "s1", ...scope, therapist_id: USER, session_date: "2026-12-01", note: "מפגש שלי" },
      { id: "s2", ...scope, therapist_id: COLLEAGUE, session_date: "2026-12-02", note: "CANARY_COLLEAGUE_SESSION" },
    ],
    school_clinic_observations: [
      { ...scope, author_id: USER, description: "תצפית שלי" },
      { ...scope, author_id: COLLEAGUE, description: "CANARY_COLLEAGUE_OBSERVATION" },
    ],
    school_clinic_ieps: [{ ...scope, created_by: COLLEAGUE, content: { text: "CANARY_COLLEAGUE_PLAN" } }],
  };
}

function mockDatabase(data: Record<string, Row[]>) {
  process.env.VITE_SUPABASE_URL = "https://supabase.test";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
  const from = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    let inserted: Row | null = null;
    const rows = () => inserted ? [inserted] : (data[table] ?? []).filter((row) =>
      filters.every(([column, value]) => !(column in row) || row[column] === value));
    const builder: Record<string, unknown> = {
      select: () => builder,
      order: () => builder,
      limit: () => builder,
      in: () => builder,
      eq: (column: string, value: unknown) => { filters.push([column, value]); return builder; },
      insert: (row: Row) => { inserted = row; return builder; },
      single: async () => ({ data: rows()[0] ?? null, error: null }),
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: rows(), count: rows().length, error: null }).then(resolve),
    };
    return builder;
  };
  mocks.createClient.mockImplementation(() => ({
    auth: { getUser: async () => ({ data: { user: { id: USER } }, error: null }) },
    from,
  }));
}

function generate(type: string) {
  const app = express();
  app.use(express.json());
  app.use(schoolClinicRouter);
  return request(app)
    .post(`/school-clinic/children/${CHILD}/reports`)
    .set("Authorization", "Bearer test-token")
    .set("x-organization-id", ORG)
    .send({ type });
}

describe("organization report route", () => {
  beforeEach(() => {
    mocks.callOpenAI.mockReset().mockResolvedValue({ summary: "סיכום תפקודי" });
  });

  it.each(
    ["גננת", "kindergarten_teacher"].flatMap((profession) =>
      ["therapist", "manager"].flatMap((role) =>
        ["summary", "parent_snapshot"].map((type) => [profession, role, type] as const))),
  )("generates for %s (%s, %s) without diagnosis or colleague text", async (profession, role, type) => {
    mockDatabase(tables(profession, role));

    const response = await generate(type);

    expect(response.status).toBe(201);
    expect(mocks.callOpenAI).toHaveBeenCalledTimes(1);
    const [system, user] = mocks.callOpenAI.mock.calls[0] as string[];
    expect(system).toContain("kindergarten teacher");
    expect(system).not.toContain("therapist writing");
    expect(user).toContain("רקע תפקודי");
    expect(user).toContain("מפגש שלי");
    expect(user).toContain("תצפית שלי");
    expect(user).not.toContain("CANARY");
    expect(user).not.toContain("medical_condition");
  });

  it("keeps diagnosis context and team evidence for a clinical manager", async () => {
    mockDatabase(tables("ריפוי בעיסוק", "manager"));

    expect((await generate("summary")).status).toBe(201);

    const [system, user] = mocks.callOpenAI.mock.calls[0] as string[];
    expect(system).toContain("clinical treatment summary");
    for (const value of ["CANARY_DIAGNOSIS", "CANARY_MEDICAL", "CANARY_COLLEAGUE_OBSERVATION", "CANARY_COLLEAGUE_PLAN"]) {
      expect(user).toContain(value);
    }
  });

  it("still rejects an unknown profession without calling the AI", async () => {
    mockDatabase(tables("אחר", "therapist"));

    expect((await generate("summary")).status).toBe(403);
    expect(mocks.callOpenAI).not.toHaveBeenCalled();
  });
});
