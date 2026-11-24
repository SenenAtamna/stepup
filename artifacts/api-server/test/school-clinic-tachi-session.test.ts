import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({
  createClient: vi.fn(),
  insertedSession: null as Record<string, unknown> | null,
  updatedGoals: [] as Array<Record<string, unknown>>,
  calendarEventTherapistId: "therapist-1",
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: fixture.createClient }));

import schoolClinicRouter from "../src/routes/school-clinic";

const organizationId = "10000000-0000-4000-8000-000000000001";
const childId = "20000000-0000-4000-8000-000000000001";
const planId = "30000000-0000-4000-8000-000000000001";
const annualGoalId = "annual-goal-1";
const poolGoalId = "40000000-0000-4000-8000-000000000001";
const calendarEventId = "50000000-0000-4000-8000-000000000001";
let server: ReturnType<ReturnType<typeof express>["listen"]>;
let url: string;

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.test");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-key");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");
  fixture.insertedSession = null;
  fixture.updatedGoals = [];
  fixture.calendarEventTherapistId = "therapist-1";
  fixture.createClient.mockImplementation((_url: string, key: string) => {
    if (key === "anon-key") {
      return {
        auth: { getUser: async () => ({ data: { user: { id: "therapist-1" } }, error: null }) },
      };
    }
    return {
      from: (table: string) => {
        const filters = new Map<string, unknown>();
        let insertPayload: Record<string, unknown> | null = null;
        const rows = () => {
          const tableRows: Record<string, Record<string, unknown>[]> = {
            profiles: [{
              id: "therapist-1",
              full_name: "מטפלת",
              email: "therapist@example.test",
              profession: "קלינאות תקשורת",
              organization_id: organizationId,
              organization_role: "therapist",
              is_admin: false,
            }],
            organization_memberships: [{
              user_id: "therapist-1",
              organization_id: organizationId,
              organization_role: "therapist",
              status: "approved",
            }],
            organizations: [{ id: organizationId, name: "גן שקד", type: "school" }],
            calendar_events: [{
              id: calendarEventId,
              therapist_id: fixture.calendarEventTherapistId,
              description: `__STEPUP_CALENDAR_EVENT_V1__:${JSON.stringify({
                eventMode: "meeting",
                childType: "organization",
                childId,
                organizationId,
              })}`,
            }],
            organization_ecological_teacher_permissions: [],
            school_clinic_children: [{ id: childId, organization_id: organizationId, active_track: "tachi" }],
            school_clinic_child_assignments: [{
              id: "assignment-1",
              organization_id: organizationId,
              child_id: childId,
              therapist_id: "therapist-1",
              status: "פעילה",
              role: "מובילה",
            }],
            organization_plan_documents: [{
              id: planId,
              organization_id: organizationId,
              child_id: childId,
              document_type: "tachi_inclusion_plan",
              school_year: "2026-2027",
              status: "approved",
              archived_at: null,
              updated_at: "2026-11-19T10:00:00.000Z",
              content: {
                values: {},
                repeatSections: {
                  tachi_goals: [{
                    id: annualGoalId,
                    values: { annual_goal: "תשתתף בפעילות חברתית." },
                    objectives: [{
                      id: "objective-1",
                      values: {
                        objective: "תצטרף למשחק לאחר הזמנה אחת.",
                        success_criteria: "בארבע מתוך חמש הזדמנויות.",
                      },
                    }],
                  }],
                },
              },
            }],
            school_clinic_goals: [{
              id: poolGoalId,
              organization_id: organizationId,
              child_id: childId,
              title: "תצטרף למשחק לאחר הזמנה אחת.",
              category: "תח״י",
              progress: 0,
              owner_therapist_id: "therapist-1",
              source_track: "tachi",
              source_key: "org:child:track:tachi:source:objective-1",
              source_plan_id: planId,
              source_goal_id: annualGoalId,
              source_objective_id: "objective-1",
              is_active: true,
              source_metadata: {
                sourceLabel: "תח״י",
                parentGoal: "תשתתף בפעילות חברתית.",
                profession: "קלינאות תקשורת",
                environment: "מסגרת הלמידה",
                successIndicator: "בארבע מתוך חמש הזדמנויות",
              },
            }],
          };
          return (tableRows[table] ?? []).filter((row) => {
            for (const [column, expected] of filters) {
              if (column === "id" && Array.isArray(expected)) {
                if (!expected.includes(row.id)) return false;
              } else if (row[column] !== expected) return false;
            }
            return true;
          });
        };
        const builder: any = {
          select: () => builder,
          eq: (column: string, value: unknown) => { filters.set(column, value); return builder; },
          is: (column: string, value: unknown) => { filters.set(column, value); return builder; },
          in: (column: string, value: unknown) => { filters.set(column, value); return builder; },
          order: () => builder,
          limit: () => builder,
          gte: () => builder,
          maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
          insert: (payload: Record<string, unknown>) => {
            insertPayload = payload;
            return builder;
          },
          update: (payload: Record<string, unknown>) => {
            fixture.updatedGoals.push(payload);
            return builder;
          },
          single: async () => {
            fixture.insertedSession = { id: "session-1", ...insertPayload };
            return { data: fixture.insertedSession, error: null };
          },
          then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
            Promise.resolve({ data: rows(), error: null }).then(resolve, reject),
        };
        return builder;
      },
    };
  });

  const app = express();
  app.use(express.json());
  app.use(schoolClinicRouter);
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/school-clinic/children/${childId}/sessions`;
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  vi.unstubAllEnvs();
});

describe("active goal pool session linkage", () => {
  it("saves the pool ID and canonical source/annual-goal metadata", async () => {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: "Bearer fixture",
        "X-Organization-Id": organizationId,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "קלינאות תקשורת",
        date: "2026-11-19",
        note: "תועד תרגול במשחק משותף.",
        formData: {
          profession: "קלינאות תקשורת",
          worked_goals: [{
            id: poolGoalId,
            description: "טקסט שנשלח מהדפדפן",
            parent_goal: "טקסט שנשלח מהדפדפן",
            status: "in_progress",
          }],
        },
      }),
    });

    expect(response.status).toBe(201);
    expect(fixture.insertedSession?.form_data).toMatchObject({
      worked_goals: [{
        id: poolGoalId,
        description: "תצטרף למשחק לאחר הזמנה אחת.",
        parent_goal: "תשתתף בפעילות חברתית.",
        source_track: "tachi",
        source_plan_id: planId,
        source_goal_id: annualGoalId,
        source_objective_id: "objective-1",
        source_label: "תח״י",
        success_indicator: "בארבע מתוך חמש הזדמנויות",
        status: "in_progress",
      }],
    });
    expect(fixture.updatedGoals).toContainEqual({ progress: 50, updated_at: expect.any(String) });
  });

  it("rejects a selected objective that is not in the child's active pool", async () => {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: "Bearer fixture",
        "X-Organization-Id": organizationId,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "קלינאות תקשורת",
        date: "2026-11-19",
        note: "תיעוד.",
        formData: {
          profession: "קלינאות תקשורת",
          worked_goals: [{ id: "foreign-goal", description: "מטרה זרה", status: "achieved" }],
        },
      }),
    });

    expect(response.status).toBe(400);
    expect(fixture.insertedSession).toBeNull();
  });

  it("saves a validated calendar meeting ID with the organization session", async () => {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: "Bearer fixture",
        "X-Organization-Id": organizationId,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "קלינאות תקשורת",
        date: "2026-11-19",
        note: "תיעוד הפגישה עם הצוות.",
        calendarEventId,
      }),
    });

    expect(response.status).toBe(201);
    expect(fixture.insertedSession?.calendar_event_id).toBe(calendarEventId);
  });

  it("rejects linking a meeting owned by another therapist", async () => {
    fixture.calendarEventTherapistId = "someone-else";
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: "Bearer fixture",
        "X-Organization-Id": organizationId,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "קלינאות תקשורת",
        date: "2026-11-19",
        note: "תיעוד הפגישה עם הצוות.",
        calendarEventId,
      }),
    });

    expect(response.status).toBe(403);
    expect(fixture.insertedSession).toBeNull();
  });
});
