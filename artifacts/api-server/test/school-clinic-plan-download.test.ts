import express from "express";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  role: "manager",
  documentType: "individual_discipline_tala",
  authorId: "author-1",
  status: "draft",
  createClient: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: fixture.createClient }));

import schoolClinicRouter from "../src/routes/school-clinic";

const organizationId = "10000000-0000-4000-8000-000000000001";
const childId = "20000000-0000-4000-8000-000000000001";
const documentId = "30000000-0000-4000-8000-000000000001";
let server: ReturnType<ReturnType<typeof express>["listen"]>;
let url: string;

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.test");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-key");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");
  fixture.role = "manager";
  fixture.documentType = "individual_discipline_tala";
  fixture.authorId = "author-1";
  fixture.status = "draft";
  fixture.createClient.mockImplementation((_url: string, key: string) => {
    if (key === "anon-key") {
      return {
        auth: { getUser: async () => ({ data: { user: { id: "viewer-1" } }, error: null }) },
      };
    }
    return {
      from: (table: string) => {
        const filters = new Map<string, unknown>();
        const builder: any = {
          select: () => builder,
          eq: (column: string, value: unknown) => { filters.set(column, value); return builder; },
          in: (column: string, value: unknown) => { filters.set(column, value); return builder; },
          gte: () => builder,
          is: (column: string, value: unknown) => { filters.set(column, value); return builder; },
          order: () => builder,
          limit: () => builder,
          maybeSingle: async () => {
            if (table === "profiles") {
              const id = filters.get("id");
              if (id === "author-1") return { data: { full_name: "מטפלת לדוגמה" }, error: null };
              return { data: {
                id: "viewer-1",
                full_name: "מנהלת לדוגמה",
                email: "manager@example.test",
                profession: "קלינאות תקשורת",
                organization_id: organizationId,
                organization_role: fixture.role,
                is_admin: false,
              }, error: null };
            }
            if (table === "school_clinic_children") return { data: { id: childId, name: "ילד לדוגמה", age: 5, class_name: "גן חובה", active_track: "tachi" }, error: null };
            if (table === "organizations") return { data: { name: "גן שקד" }, error: null };
            if (table === "school_clinic_child_assignments") return { data: { id: "assignment-1" }, error: null };
            if (table === "organization_plan_documents") {
              if (filters.get("document_type") === "child_overarching_goals") return { data: null, error: null };
              return { data: {
                id: documentId,
                document_type: fixture.documentType,
                discipline_key: "speech_language_therapy",
                school_year: "2026-2027",
                period: "beginning",
                content: fixture.documentType === "tachi_inclusion_plan"
                  ? {
                      values: { committee_reference_type: "לא תועד", evaluation_stage: "גיבוש תחילת שנה" },
                      repeatSections: {
                        tachi_goals: [{
                          id: "annual-goal-1",
                          values: { annual_goal: "תצטרף לפעילות קבוצתית." },
                          objectives: [{
                            id: "objective-1",
                            values: { objective: "תצטרף למשחק לאחר הזמנה אחת." },
                          }],
                        }],
                      },
                      fictionalDemo: true,
                    }
                  : { values: { discipline_role: "קלינאי/ת תקשורת" }, fictionalDemo: true },
                status: fixture.status,
                version: 1,
                author_id: fixture.authorId,
                updated_at: "2026-11-13T00:00:00Z",
                archived_at: null,
              }, error: null };
            }
            if (table === "school_clinic_child_educational_settings") {
              return { data: { setting_type: "mainstream_personal_eligibility" }, error: null };
            }
            return { data: null, error: null };
          },
          then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => {
            const rows = table === "organization_memberships"
              ? [{
                  user_id: "viewer-1",
                  organization_id: organizationId,
                  organization_role: fixture.role,
                  status: "approved",
                }]
              : table === "school_clinic_child_assignments"
                ? [{ therapist_id: "teacher-1" }]
                : table === "school_clinic_sessions" && fixture.documentType === "tachi_inclusion_plan"
                  ? [{
                      session_date: "2026-11-18",
                      therapist_id: "teacher-1",
                      note: "תועד תרגול משחק משותף.",
                      form_data: {
                        worked_goals: [{
                          id: "tachi-30000000-0000-4000-8000-000000000001-goal-annual-goal-1-0-objective-0",
                          description: "תצטרף למשחק לאחר הזמנה אחת.",
                          parent_goal: "תצטרף לפעילות קבוצתית.",
                          status: "achieved",
                        }],
                      },
                    }]
                : table === "profiles" && Array.isArray(filters.get("id"))
                  ? [
                      { id: "viewer-1", full_name: "מנהלת הגן", profession: "kindergarten_teacher" },
                      { id: "teacher-1", full_name: "מחנכת הגן", profession: "kindergarten_teacher" },
                    ].filter((profile) => (filters.get("id") as string[]).includes(profile.id))
              : table === "organizations"
                ? [{ id: organizationId, name: "ארגון לדוגמה", type: "school" }]
                : [];
            return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
          },
        };
        return builder;
      },
    };
  });

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).log = { error: (...args: unknown[]) => console.error(...args) };
    next();
  });
  app.use(schoolClinicRouter);
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/school-clinic/children/${childId}/plan-documents/${documentId}/docx`;
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  vi.unstubAllEnvs();
});

describe("organization plan Word download authorization", () => {
  it("lets a manager download a role plan as a labeled Word file", async () => {
    const response = await fetch(url, {
      headers: { Authorization: "Bearer fixture", "X-Organization-Id": organizationId },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(response.headers.get("content-disposition")).toContain(
      `filename*=UTF-8''${encodeURIComponent("קלינאות תקשורת-תלא-2026-2027-1.docx")}`,
    );
    expect(Number(response.headers.get("content-length"))).toBeGreaterThan(0);
  });

  it("keeps the shared TAHI plan filename unchanged", async () => {
    fixture.documentType = "tachi_inclusion_plan";
    const response = await fetch(url, {
      headers: { Authorization: "Bearer fixture", "X-Organization-Id": organizationId },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain(
      `filename*=UTF-8''${encodeURIComponent("תוכנית-תחי-2026-2027-1.docx")}`,
    );
  });

  it("includes the child's class and the active team's names in the TAHI document", async () => {
    fixture.documentType = "tachi_inclusion_plan";
    fixture.status = "approved";
    const response = await fetch(url, {
      headers: { Authorization: "Bearer fixture", "X-Organization-Id": organizationId },
    });
    expect(response.status, await response.clone().text()).toBe(200);
    const directory = mkdtempSync(join(tmpdir(), "stepup-tachi-route-"));
    const filePath = join(directory, "plan.docx");
    try {
      writeFileSync(filePath, Buffer.from(await response.arrayBuffer()));
      const xml = execFileSync("unzip", ["-p", filePath, "word/document.xml"], { encoding: "utf8" });
      expect(xml).toContain("גן חובה");
      expect(xml).toContain("גן שקד");
      expect(xml).toContain("מחנכת הגן");
      expect(xml).toContain("מנהלת הגן");
      expect(xml).toContain("נתוני תרגול שנצברו לצורך הערכה תקופתית");
      expect(xml).toContain("מספר תרגולים");
      expect(xml).toContain("תועד תרגול משחק משותף");
      expect(xml).toContain("הושג");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("lets a therapist export their own individual plan without a manager", async () => {
    fixture.role = "therapist";
    fixture.authorId = "viewer-1";
    const response = await fetch(url, {
      headers: { Authorization: "Bearer fixture", "X-Organization-Id": organizationId },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  });

  it("does not let a regular team member download another role's plan", async () => {
    fixture.role = "therapist";
    const response = await fetch(url, {
      headers: { Authorization: "Bearer fixture", "X-Organization-Id": organizationId },
    });
    expect(response.status).toBe(403);
  });
});
