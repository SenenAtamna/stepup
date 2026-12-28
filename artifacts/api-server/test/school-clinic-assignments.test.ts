import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getOpenAIQualityModel } from "@workspace/integrations-openai-ai-server";
import {
  getApprovedClinicalGoals,
  normalizeApprovedGoalText,
} from "@workspace/stepup-catalog/approved-clinical-goal-catalog";
import { AiGenerationError } from "../src/lib/ai-failure-alerts";
import { getLibraryProfessionQuestionnaire } from "../src/routes/smart-content/library";

vi.mock("../src/lib/ai-usage-caps", () => ({
  enforceAiUsageCap: async () => true,
}));

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  callOpenAIWithRetry: vi.fn(),
  uploadOrganizationReport: vi.fn(),
  userId: "tm-1",
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

vi.mock("../src/routes/smart-content/engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/routes/smart-content/engine")>();
  return { ...actual, callOpenAIWithRetry: mocks.callOpenAIWithRetry };
});

import schoolClinicRouter, {
  isOrganizationProfileComplete,
} from "../src/routes/school-clinic";
import {
  migrateLegacyChildAssignments,
  migrateLegacyLocalStorageSnapshot,
} from "../../stepup-school-clinic/src/lib/childAssignments";

type Row = Record<string, any>;

const organizationId = "org-test";
const otherOrganizationId = "org-other";
const calendarOrganizationId = "11111111-1111-4111-8111-111111111111";
const children: Row[] = [];
const assignments: Row[] = [];
const goals: Row[] = [];
const sessions: Row[] = [];
const notes: Row[] = [];
const observations: Row[] = [];
const ieps: Row[] = [];
const childProfiles: Row[] = [];
const parentConversations: Row[] = [];
const organizationReports: Row[] = [];
const organizationDocumentDeliveries: Row[] = [];
const goalBankRows: Row[] = [];
const tableReads: string[] = [];
let idCounter = 0;
let assignmentRpcCalls = 0;
let assignmentRpcTail: Promise<void> = Promise.resolve();
let organizationDocumentWorkCount = 0;
let organizationDeletionInProgress = false;
let calendarChildrenFixtureEnabled = false;
let calendarEventLinkColumnMissing = false;
let calendarMembershipRevoked = false;
let calendarManagerMembershipRevoked = false;
let actorProfession = "ריפוי בעיסוק";
let secondaryProfession = "קלינאות תקשורת";
let organizationSessionEvidenceError: { message: string; code?: string } | null = null;
let organizationSessionEvidenceReject: Error | null = null;
let organizationSessionEvidenceCount: number | null = null;

function nextId(_prefix: string) {
  idCounter += 1;
  return `00000000-0000-4000-8000-${idCounter.toString().padStart(12, "0")}`;
}

function matches(row: Row, filters: Array<[string, unknown]>, inFilters: Array<[string, unknown[]]>) {
  return (
    filters.every(([key, value]) => row[key] === value) &&
    inFilters.every(([key, values]) => values.includes(row[key]))
  );
}

function queryFor(table: string) {
  let operation: "select" | "insert" | "update" | "upsert" = "select";
  let payload: Row | Row[] | undefined;
  const filters: Array<[string, unknown]> = [];
  const inFilters: Array<[string, unknown[]]> = [];
  let selectedColumns: string | undefined;
  let countExact = false;
  let limitValue: number | undefined;

  const builder: any = {
    select(columns = "*", options?: { count?: string }) {
      selectedColumns = columns;
      countExact = options?.count === "exact";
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
    not() {
      return builder;
    },
    order() {
      return builder;
    },
    limit(value: number) {
      limitValue = value;
      return builder;
    },
    insert(value: Row | Row[]) {
      operation = "insert";
      payload = value;
      return builder;
    },
    update(value: Row) {
      operation = "update";
      payload = value;
      return builder;
    },
    upsert(value: Row) {
      operation = "upsert";
      payload = value;
      return builder;
    },
    maybeSingle: async () => resolve(true),
    single: async () => resolve(true),
    then(onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) {
      return Promise.resolve().then(() => resolve(false)).then(onFulfilled, onRejected);
    },
  };

  function tableRows() {
    if (table === "school_clinic_children") return children;
    if (table === "school_clinic_child_assignments") return assignments;
    if (table === "school_clinic_goals") return goals;
    if (table === "school_clinic_sessions") return sessions;
    if (table === "school_clinic_notes") return notes;
    if (table === "school_clinic_observations") return observations;
    if (table === "school_clinic_ieps") return ieps;
    if (table === "school_clinic_child_profiles") return childProfiles;
    if (table === "school_clinic_parent_conversations") return parentConversations;
    if (table === "school_clinic_reports") return organizationReports;
    if (table === "school_clinic_document_deliveries") return organizationDocumentDeliveries;
    if (table === "goal_bank") return goalBankRows;
    if (table === "organizations") {
      return [
        { id: organizationId, name: "ארגון בדיקה" },
        { id: otherOrganizationId, name: "ארגון בדיקה אחר" },
        ...(calendarChildrenFixtureEnabled
          ? [{ id: calendarOrganizationId, name: "גן בדיקה" }]
          : []),
      ];
    }
    if (table === "organization_memberships") {
      return [
        { organization_id: organizationId, user_id: "tm-1", organization_role: "manager", status: "approved" },
        { organization_id: organizationId, user_id: "tm-2", organization_role: "therapist", status: "approved" },
        { organization_id: organizationId, user_id: "tm-3", organization_role: "therapist", status: "approved" },
        ...(calendarChildrenFixtureEnabled
          ? [
              { organization_id: calendarOrganizationId, user_id: "tm-1", organization_role: "manager", status: calendarManagerMembershipRevoked ? "revoked" : "approved" },
              { organization_id: calendarOrganizationId, user_id: "tm-2", organization_role: "therapist", status: calendarMembershipRevoked ? "revoked" : "approved" },
            ]
          : []),
      ];
    }
    if (table === "profiles") {
      return [
        { id: "tm-1", full_name: "מטפלת אחת", email: "one@test", profession: actorProfession, organization_id: organizationId, organization_role: "manager", is_admin: false },
        { id: "tm-2", full_name: "מטפלת שתיים", email: "two@test", profession: secondaryProfession, organization_id: organizationId, organization_role: "therapist", is_admin: false },
        { id: "tm-3", full_name: "מטפלת שלוש", email: "three@test", profession: "פיזיותרפיה", organization_id: organizationId, organization_role: "therapist", is_admin: false },
        { id: "tm-admin", full_name: "מנהל מערכת", email: "admin@test", profession: null, organization_id: null, organization_role: null, is_admin: true },
      ];
    }
    if (table === "school_clinic_audit_log") return [];
    return [];
  }

  function resolve(single: boolean) {
    if (table === "school_clinic_sessions" && countExact) {
      if (organizationSessionEvidenceReject) throw organizationSessionEvidenceReject;
      if (organizationSessionEvidenceError) {
        return { data: null, count: null, error: organizationSessionEvidenceError };
      }
    }
    if (
      table === "school_clinic_sessions" &&
      operation === "select" &&
      calendarEventLinkColumnMissing &&
      selectedColumns?.split(",").map((column) => column.trim()).includes("calendar_event_id")
    ) {
      return {
        data: null,
        error: {
          code: "42703",
          message: "column school_clinic_sessions.calendar_event_id does not exist",
        },
      };
    }
    const rows = tableRows();
    if (operation === "insert") {
      const inserted = Array.isArray(payload) ? payload : [payload];
      const created = inserted.map((item) => ({
        ...item,
        id: item?.id ?? nextId(table),
        created_at: item?.created_at ?? "2026-09-15T00:00:00.000Z",
        updated_at: item?.updated_at ?? "2026-09-15T00:00:00.000Z",
      }));
      rows.push(...created);
      return { data: single ? created[0] : created, error: null };
    }
    if (operation === "update") {
      const matched = rows.filter((row) => matches(row, filters, inFilters));
      matched.forEach((row) => Object.assign(row, payload));
      return { data: single ? matched[0] ?? null : matched, error: null };
    }
    if (operation === "upsert") {
      const item = Array.isArray(payload) ? payload[0] : payload;
      const existing = rows.find((row) =>
        row.child_id === item?.child_id && row.therapist_id === item?.therapist_id,
      );
      if (existing) {
        Object.assign(existing, item);
        return { data: single ? existing : [existing], error: null };
      }
      const created = {
        ...item,
        id: item?.id ?? nextId(table),
        created_at: "2026-09-15T00:00:00.000Z",
        updated_at: "2026-09-15T00:00:00.000Z",
      };
      rows.push(created);
      return { data: single ? created : [created], error: null };
    }

    const filtered = rows.filter((row) => matches(row, filters, inFilters));
    const limited = limitValue === undefined ? filtered : filtered.slice(0, limitValue);
    const data = selectedColumns && selectedColumns !== "*" ? limited.map((row) => {
      const selected = selectedColumns!.split(",").map((column) => column.trim());
      return Object.fromEntries(selected.map((column) => [column, row[column]]));
    }) : limited;
    return {
      data: single ? data[0] ?? null : data,
      ...(table === "school_clinic_sessions" && countExact
        ? { count: organizationSessionEvidenceCount ?? filtered.length }
        : {}),
      error: null,
    };
  }

  return builder;
}

function resetDatabase() {
  children.length = 0;
  assignments.length = 0;
  goals.length = 0;
  sessions.length = 0;
  notes.length = 0;
  observations.length = 0;
  ieps.length = 0;
  childProfiles.length = 0;
  parentConversations.length = 0;
  organizationReports.length = 0;
  organizationDocumentDeliveries.length = 0;
  goalBankRows.length = 0;
  tableReads.length = 0;
  idCounter = 0;
  assignmentRpcCalls = 0;
  assignmentRpcTail = Promise.resolve();
  organizationDocumentWorkCount = 0;
  organizationDeletionInProgress = false;
  calendarChildrenFixtureEnabled = false;
  calendarEventLinkColumnMissing = false;
  calendarMembershipRevoked = false;
  calendarManagerMembershipRevoked = false;
  actorProfession = "ריפוי בעיסוק";
  secondaryProfession = "קלינאות תקשורת";
  organizationSessionEvidenceError = null;
  organizationSessionEvidenceReject = null;
  organizationSessionEvidenceCount = null;
  mocks.userId = "tm-1";
  mocks.callOpenAIWithRetry.mockReset();
  mocks.uploadOrganizationReport.mockReset().mockResolvedValue({ error: null });
}

function replaceAssignmentsAtomically(args: Record<string, any>) {
  const operation = assignmentRpcTail.then(async () => {
    assignmentRpcCalls += 1;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    const selected = Array.isArray(args.p_assignments) ? args.p_assignments : [];
    const existingRows = assignments.filter((row) =>
      row.organization_id === args.p_organization_id
      && row.child_id === args.p_child_id
      && row.status === "פעילה",
    );
    for (const row of existingRows) {
      const next = selected.find((assignment: Row) =>
        assignment.therapistId === row.therapist_id && assignment.role === row.role,
      );
      if (!next) {
        Object.assign(row, { status: "לא פעילה", end_date: "2026-09-15" });
      }
    }
    for (const assignment of selected) {
      const previous = assignments.find((row) =>
        row.organization_id === args.p_organization_id
        && row.child_id === args.p_child_id
        && row.status === "פעילה"
        && row.therapist_id === assignment.therapistId
        && row.role === assignment.role,
      );
      if (previous) continue;
      assignments.push({
        organization_id: args.p_organization_id,
        child_id: args.p_child_id,
        therapist_id: assignment.therapistId,
        role: assignment.role,
        status: "פעילה",
        start_date: assignment.startDate || "2026-09-15",
        created_by: args.p_user_id,
        id: nextId("school_clinic_child_assignments"),
      });
    }
    return { data: null, error: null };
  });
  assignmentRpcTail = operation.then(() => undefined, () => undefined);
  return operation;
}

async function withServer(callback: (baseUrl: string) => Promise<void>) {
  process.env.VITE_SUPABASE_URL = "https://supabase.test";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
  mocks.createClient.mockImplementation((_url: string, key: string) => {
    if (key === "anon-key") {
      return {
        auth: {
          getUser: async () => ({ data: { user: { id: mocks.userId } }, error: null }),
        },
      };
    }
    return {
      from: (table: string) => {
        tableReads.push(table);
        return queryFor(table);
      },
      storage: {
        from: () => ({ upload: mocks.uploadOrganizationReport }),
      },
      rpc: (name: string, args: Record<string, any>) => {
        if (name === "set_school_clinic_child_active_track") {
          const child = children.find((row) => row.id === args.p_child_id && row.organization_id === args.p_organization_id);
          if (!child) return Promise.resolve({ data: null, error: { code: "P0002" } });
          child.active_track = args.p_track;
          child.active_track_manually_set = args.p_manually_set;
          return Promise.resolve({ data: child, error: null });
        }
        if (name === "replace_school_clinic_child_assignments") return replaceAssignmentsAtomically(args);
        if (name === "claim_school_clinic_organization_document_work") {
          if (organizationDeletionInProgress) return Promise.resolve({ data: false, error: null });
          organizationDocumentWorkCount += 1;
          return Promise.resolve({ data: true, error: null });
        }
        if (name === "release_school_clinic_organization_document_work") {
          organizationDocumentWorkCount = Math.max(organizationDocumentWorkCount - 1, 0);
          return Promise.resolve({ data: null, error: null });
        }
        if (name === "begin_school_clinic_organization_deletion") {
          if (organizationDeletionInProgress || organizationDocumentWorkCount > 0) {
            return Promise.resolve({ data: false, error: null });
          }
          organizationDeletionInProgress = true;
          return Promise.resolve({ data: true, error: null });
        }
        if (name === "finish_school_clinic_organization_deletion") {
          organizationDeletionInProgress = false;
          return Promise.resolve({ data: null, error: null });
        }
        return Promise.resolve({ data: null, error: new Error(`unexpected RPC ${name}`) });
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

async function request(baseUrl: string, path: string, init: RequestInit = {}) {
  return fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      Authorization: "Bearer test-token",
      "Content-Type": "application/json",
      "X-Organization-Id": organizationId,
      ...(init.headers ?? {}),
    },
  });
}

const childBody = (childName = "ילד בדיקה") => ({
  name: childName,
  age: 8,
  className: "ג׳2",
  status: "פעיל",
});

const teamAssignments = [
  { therapistId: "tm-1", role: "מובילה", startDate: "2026-09-01" },
  { therapistId: "tm-2", role: "מטפלת נוספת", startDate: "2026-09-01" },
];

describe("school/clinic care-team regression coverage", () => {
  beforeEach(resetDatabase);

  it("returns only actively assigned organization children from the read-only calendar endpoint", async () => {
    mocks.userId = "tm-2";
    calendarChildrenFixtureEnabled = true;
    const assignedChildId = "22222222-2222-4222-8222-222222222222";
    const unassignedChildId = "33333333-3333-4333-8333-333333333333";
    children.push(
      { id: assignedChildId, organization_id: calendarOrganizationId, name: "תלמידה משויכת", age: 7 },
      { id: unassignedChildId, organization_id: calendarOrganizationId, name: "תלמיד לא משויך", age: 8 },
    );
    assignments.push({
      organization_id: calendarOrganizationId,
      child_id: assignedChildId,
      therapist_id: "tm-2",
      status: "פעילה",
    });
    const beforeChildren = structuredClone(children);
    const beforeAssignments = structuredClone(assignments);

    await withServer(async (baseUrl) => {
      const response = await request(
        baseUrl,
        `/school-clinic/calendar-children?organization_id=${calendarOrganizationId}`,
      );
      expect(response.status).toBe(200);
      const payload = await response.json();
      expect(payload.organization).toEqual({ id: calendarOrganizationId, name: "גן בדיקה" });
      expect(payload.children).toEqual([
        { id: assignedChildId, name: "תלמידה משויכת", age: 7 },
      ]);
      expect(response.headers.get("cache-control")).toBe("no-store");
    });

    expect(children).toEqual(beforeChildren);
    expect(assignments).toEqual(beforeAssignments);
  });

  it("returns authorized calendar children when the optional session-event link column is absent", async () => {
    mocks.userId = "tm-2";
    calendarChildrenFixtureEnabled = true;
    calendarEventLinkColumnMissing = true;
    const assignedChildId = "22222222-2222-4222-8222-222222222222";
    children.push({
      id: assignedChildId,
      organization_id: calendarOrganizationId,
      name: "תלמידה משויכת",
      age: 7,
    });
    assignments.push({
      organization_id: calendarOrganizationId,
      child_id: assignedChildId,
      therapist_id: "tm-2",
      status: "פעילה",
    });

    await withServer(async (baseUrl) => {
      const response = await request(
        baseUrl,
        `/school-clinic/calendar-children?organization_id=${calendarOrganizationId}`,
      );
      expect(response.status).toBe(200);
      const payload = await response.json();
      expect(payload.children).toEqual([
        { id: assignedChildId, name: "תלמידה משויכת", age: 7 },
      ]);
      expect(payload.linkedCalendarEventIds).toEqual([]);
    });
  });

  it("lets an approved organization manager see the organization child list", async () => {
    mocks.userId = "tm-1";
    calendarChildrenFixtureEnabled = true;
    children.push(
      { id: "22222222-2222-4222-8222-222222222222", organization_id: calendarOrganizationId, name: "תלמידה אחת", age: 7 },
      { id: "33333333-3333-4333-8333-333333333333", organization_id: calendarOrganizationId, name: "תלמיד שני", age: 8 },
    );

    await withServer(async (baseUrl) => {
      const response = await request(
        baseUrl,
        `/school-clinic/calendar-children?organization_id=${calendarOrganizationId}`,
      );
      expect(response.status).toBe(200);
      const payload = await response.json();
      expect(payload.children).toHaveLength(2);
    });
  });

  it("does not expose organization children to users without an approved membership", async () => {
    mocks.userId = "tm-3";
    calendarChildrenFixtureEnabled = true;
    children.push({
      id: "22222222-2222-4222-8222-222222222222",
      organization_id: calendarOrganizationId,
      name: "תלמיד חסוי",
      age: 7,
    });

    await withServer(async (baseUrl) => {
      const response = await request(
        baseUrl,
        `/school-clinic/calendar-children?organization_id=${calendarOrganizationId}`,
      );
      expect(response.status).toBe(403);
      expect(await response.json()).not.toHaveProperty("children");
    });
  });

  it("rechecks approved membership and active child assignment before saving an organization link", async () => {
    mocks.userId = "tm-2";
    calendarChildrenFixtureEnabled = true;
    const assignedChildId = "22222222-2222-4222-8222-222222222222";
    children.push({
      id: assignedChildId,
      organization_id: calendarOrganizationId,
      name: "תלמידה משויכת",
      age: 7,
    });

    await withServer(async (baseUrl) => {
      const checkAccess = () => request(baseUrl, "/school-clinic/calendar-child-access", {
        method: "POST",
        body: JSON.stringify({
          organization_id: calendarOrganizationId,
          child_id: assignedChildId,
        }),
      });

      const noAssignment = await checkAccess();
      expect(noAssignment.status).toBe(403);

      const assignment = {
        organization_id: calendarOrganizationId,
        child_id: assignedChildId,
        therapist_id: "tm-2",
        status: "פעילה",
      };
      assignments.push(assignment);
      const activeAssignment = await checkAccess();
      expect(activeAssignment.status).toBe(200);
      expect(await activeAssignment.json()).toEqual({ allowed: true });

      assignment.status = "לא פעילה";
      const revokedAssignment = await checkAccess();
      expect(revokedAssignment.status).toBe(403);

      // Removing the approved membership must deny even when the assignment row remains active.
      calendarMembershipRevoked = true;
      assignment.status = "פעילה";
      const afterMembershipRevoked = await checkAccess();
      expect(afterMembershipRevoked.status).toBe(403);
    });
  });

  it("allows an approved manager to link an unassigned child event but denies removed access", async () => {
    calendarChildrenFixtureEnabled = true;
    const childId = "22222222-2222-4222-8222-222222222222";
    children.push({
      id: childId,
      organization_id: calendarOrganizationId,
      name: "תלמיד ללא שיוך אישי",
      age: 7,
    });

    await withServer(async (baseUrl) => {
      const checkAccess = () => request(baseUrl, "/school-clinic/calendar-child-access", {
        method: "POST",
        body: JSON.stringify({
          organization_id: calendarOrganizationId,
          child_id: childId,
        }),
      });

      // Managers can schedule organization-wide events without a child assignment.
      const managerAccess = await checkAccess();
      expect(managerAccess.status).toBe(200);
      expect(await managerAccess.json()).toEqual({ allowed: true });
      expect(assignments).toHaveLength(0);

      // An approved therapist still needs an active assignment to this child.
      mocks.userId = "tm-2";
      const unassignedTherapistAccess = await checkAccess();
      expect(unassignedTherapistAccess.status).toBe(403);

      // A manager whose organization membership was revoked can no longer link events.
      mocks.userId = "tm-1";
      calendarManagerMembershipRevoked = true;
      const removedManagerAccess = await checkAccess();
      expect(removedManagerAccess.status).toBe(403);
    });
  });

  it("does not expose the removed organization profession override route", async () => {
    await withServer(async (baseUrl) => {
      const response = await request(baseUrl, "/school-clinic/team/11111111-1111-4111-8111-111111111111/profession", {
        method: "PUT", body: JSON.stringify({ profession: "kindergarten_teacher" }),
      });
      expect(response.status).toBe(404);
    });
  });

  it("uses the member's canonical profile profession and does not query legacy overrides", async () => {
    actorProfession = "kindergarten_teacher";
    await withServer(async (baseUrl) => {
      const response = await request(baseUrl, "/school-clinic/workspace");
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.currentUserProfession).toBe("גננת");
      expect(body.currentUserRole).toBe("manager");
      expect(body.team.find((m: Row) => m.id === "tm-1").focus).toBe("גננת");
      expect(body.team.find((m: Row) => m.id === "tm-2").focus).toBe("קלינאות תקשורת");
      expect(body.team.find((m: Row) => m.id === "tm-1")).not.toHaveProperty("organizationProfession");
      expect(tableReads).not.toContain("organization_ecological_teacher_permissions");
    });
  });

  it("limits kindergarten workspace profiles and diagnosis fields without changing manager or clinician access", async () => {
    const childId = "44444444-4444-4444-8444-444444444444";
    actorProfession = "ריפוי בעיסוק";
    secondaryProfession = "גננת";
    mocks.userId = "tm-2";
    children.push({
      id: childId,
      organization_id: organizationId,
      name: "ילד בדיקה",
      age: 5,
      class_name: "גן",
      status: "פעיל",
    });
    assignments.push(
      {
        id: "assignment-kindergarten",
        organization_id: organizationId,
        child_id: childId,
        therapist_id: "tm-2",
        role: "גננת",
        status: "פעילה",
        start_date: "2026-09-01",
      },
      {
        id: "assignment-clinician",
        organization_id: organizationId,
        child_id: childId,
        therapist_id: "tm-3",
        role: "מטפל/ת נוסף/ת",
        status: "פעילה",
        start_date: "2026-09-01",
      },
    );
    childProfiles.push(
      {
        id: "kindergarten-profile",
        organization_id: organizationId,
        child_id: childId,
        therapist_id: "tm-2",
        profession: "גננת",
        content: {
          diagnosis: "אבחנה פרטית ישנה",
          diagnosisStatus: "confirmed",
          medicalDiagnosisNotes: "שדה אבחנה נוסף",
          background: "פרופיל גננת זמין",
          answers: { kindergarten_domain: ["מידע גננת"] },
        },
        updated_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "clinical-profile",
        organization_id: organizationId,
        child_id: childId,
        therapist_id: "tm-3",
        profession: "פיזיותרפיה",
        content: {
          diagnosis: "מידע קליני חסוי",
          diagnosisStatus: "in_evaluation",
          background: "פרופיל קליני שאינו מיועד לגננת",
          answers: { clinical_domain: ["תשובה קלינית חסויה"] },
        },
        updated_at: "2026-12-02T00:00:00.000Z",
      },
    );

    await withServer(async (baseUrl) => {
      const kindergartenResponse = await request(
        baseUrl,
        `/school-clinic/workspace?child_id=${childId}`,
      );
      expect(kindergartenResponse.status).toBe(200);
      const kindergartenWorkspace = await kindergartenResponse.json();
      expect(kindergartenWorkspace.clinicalProfiles).toHaveLength(1);
      expect(kindergartenWorkspace.clinicalProfiles[0]).toMatchObject({
        therapistId: "tm-2",
        profession: "גננת",
        content: {
          background: "פרופיל גננת זמין",
          answers: { kindergarten_domain: ["מידע גננת"] },
        },
      });
      expect(kindergartenWorkspace.clinicalProfiles[0].content).not.toHaveProperty("diagnosis");
      expect(kindergartenWorkspace.clinicalProfiles[0].content).not.toHaveProperty("diagnosisStatus");
      expect(kindergartenWorkspace.clinicalProfiles[0].content).not.toHaveProperty("medicalDiagnosisNotes");
      const kindergartenResponseText = JSON.stringify(kindergartenWorkspace);
      expect(kindergartenResponseText).not.toContain("מידע קליני חסוי");
      expect(kindergartenResponseText).not.toContain("תשובה קלינית חסויה");
      expect(kindergartenResponseText).not.toContain("אבחנה פרטית ישנה");
      expect(kindergartenResponseText).not.toContain("שדה אבחנה נוסף");

      mocks.userId = "tm-1";
      const managerResponse = await request(baseUrl, `/school-clinic/workspace?child_id=${childId}`);
      const managerWorkspace = await managerResponse.json();
      expect(managerResponse.status).toBe(200);
      expect(managerWorkspace.clinicalProfiles).toHaveLength(2);
      expect(managerWorkspace.clinicalProfiles.some((profile: Row) => profile.therapistId === "tm-3")).toBe(true);

      mocks.userId = "tm-3";
      const clinicianResponse = await request(baseUrl, `/school-clinic/workspace?child_id=${childId}`);
      const clinicianWorkspace = await clinicianResponse.json();
      expect(clinicianResponse.status).toBe(200);
      expect(clinicianWorkspace.clinicalProfiles).toHaveLength(2);
      expect(clinicianWorkspace.clinicalProfiles.some((profile: Row) => profile.therapistId === "tm-2")).toBe(true);
    });
  });

  it("records an assigned teacher's own session from her primary profile profession", async () => {
    actorProfession = "גננת";
    await withServer(async (baseUrl) => {
      const created = await request(baseUrl, "/school-clinic/children", {
        method: "POST", body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      expect(created.status).toBe(201);
      const path = `/school-clinic/children/${children[0].id}/sessions`;
      const response = await request(baseUrl, path, {
        method: "POST", body: JSON.stringify({ type: "גננת", note: "תצפית אישית", date: "2026-11-12", formData: { profession: "גננת" } }),
      });
      expect(response.status).toBe(201);
      expect(sessions[0]).toMatchObject({ therapist_id: "tm-1", session_type: "גננת", organization_id: organizationId });
      const wrongProfession = await request(baseUrl, path, {
        method: "POST", body: JSON.stringify({ type: "ריפוי בעיסוק", note: "לא", date: "2026-11-12" }),
      });
      expect(wrongProfession.status).toBe(403);
      expect(sessions).toHaveLength(1);
    });
  });

  it("saves a therapist-owned organization profile using the server profile and active assignment", async () => {
    await withServer(async (baseUrl) => {
      const created = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = (await created.json()).child.id;

      const response = await request(baseUrl, `/school-clinic/children/${childId}/professional-profile`, {
        method: "PUT",
        body: JSON.stringify({
          profession: "חינוך מיוחד",
          therapistId: "tm-2",
          content: {
            diagnosis: "",
            background: "נדרש זמן להתארגנות",
            answers: { ot_posture: ["בחירה שנבחרה"] },
            notes: {},
            strengths: "",
            adaptations: "",
          },
        }),
      });
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.profile).toMatchObject({
        childId,
        therapistId: "tm-1",
        profession: "ריפוי בעיסוק",
        isComplete: true,
      });
      expect(childProfiles).toHaveLength(1);
      expect(childProfiles[0]).toMatchObject({
        organization_id: organizationId,
        child_id: childId,
        therapist_id: "tm-1",
        profession: "ריפוי בעיסוק",
      });
      expect(childProfiles[0].content.answers).toEqual({ ot_posture: ["בחירה שנבחרה"] });
    });
  });

  it("accepts a class teacher's professional profile using the education profession", async () => {
    actorProfession = "מחנכת כיתה";
    await withServer(async (baseUrl) => {
      const created = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = (await created.json()).child.id;

      const response = await request(baseUrl, `/school-clinic/children/${childId}/professional-profile`, {
        method: "PUT",
        body: JSON.stringify({
          content: {
            diagnosis: "",
            background: "מובילה את הלמידה בכיתה ומשלבת תמיכה חזותית.",
            answers: { class_teacher_learning: ["השתתפות עם התאמה"] },
            notes: {},
            strengths: "מזהה חוזקות ותחומי עניין של התלמיד.",
            adaptations: "הנחיות קצרות ומדורגות.",
          },
        }),
      });
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.profile).toMatchObject({
        childId,
        therapistId: "tm-1",
        profession: "מחנכת כיתה",
        isComplete: true,
      });
      expect(childProfiles).toHaveLength(1);
      expect(childProfiles[0]).toMatchObject({
        child_id: childId,
        therapist_id: "tm-1",
        profession: "מחנכת כיתה",
      });
    });
  });

  it("recommends approved kindergarten goals without sending diagnosis data to AI", async () => {
    actorProfession = "גננת";
    await withServer(async (baseUrl) => {
      const created = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = (await created.json()).child.id;
      children[0].age = 5;

      const response = await request(baseUrl, `/school-clinic/children/${childId}/professional-profile`, {
        method: "PUT",
        body: JSON.stringify({
          content: {
            diagnosis: "DIAGNOSIS_LEAK_SENTINEL",
            diagnosisStatus: "confirmed",
            selectedDomainIds: ["kindergarten_routines"],
            background: "משתתפת בשגרות הגן עם הכנה מראש",
            answers: { kt_routine_participation: ["עם תזכורת או הכנה"] },
            notes: {
              kindergarten_routines: "תזכורת חזותית מסייעת להשלמת שגרת הבוקר.",
            },
            strengths: "יוזמת משחק חופשי",
            adaptations: "",
          },
        }),
      });
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.profile).toMatchObject({
        childId,
        therapistId: "tm-1",
        profession: "גננת",
        isComplete: true,
      });
      expect(body.profile.content).not.toHaveProperty("diagnosis");
      expect(body.profile.content).not.toHaveProperty("diagnosisStatus");
      expect(childProfiles[0].content).toMatchObject({
        diagnosis: "",
        diagnosisStatus: "none",
      });
      expect(childProfiles).toHaveLength(1);
      expect(childProfiles[0]).toMatchObject({
        organization_id: organizationId,
        child_id: childId,
        therapist_id: "tm-1",
        profession: "גננת",
      });
      expect(childProfiles[0].content.answers).toEqual({
        kt_routine_participation: ["עם תזכורת או הכנה"],
      });
      const profileId = "00000000-0000-4000-8000-000000000001";
      childProfiles[0].id = profileId;
      const recommendations = await request(baseUrl, `/school-clinic/children/${childId}/ieps/recommend-goals`, {
        method: "POST",
        body: JSON.stringify({ profileId }),
      });
      const recommendationBody = await recommendations.json();

      expect(recommendations.status).toBe(200);
      expect(recommendationBody.recommendations.length).toBeGreaterThanOrEqual(3);
      expect(recommendationBody.recommendations.length).toBeLessThanOrEqual(6);
      expect(recommendationBody.recommendations.every((goal: Row) =>
        typeof goal.id === "string" && typeof goal.description === "string",
      )).toBe(true);
      expect(JSON.stringify(recommendationBody)).not.toContain("DIAGNOSIS_LEAK_SENTINEL");
      expect(mocks.callOpenAIWithRetry).toHaveBeenCalledOnce();
      const prompt = mocks.callOpenAIWithRetry.mock.calls[0]?.[1] as string;
      expect(prompt).toContain("kindergarten_routines");
      expect(prompt).toContain("kt_routine_participation");
      expect(prompt).toContain("תזכורת חזותית מסייעת להשלמת שגרת הבוקר.");
      expect(prompt).not.toContain("DIAGNOSIS_LEAK_SENTINEL");
      expect(prompt).not.toMatch(/diagnosis/iu);
      expect(prompt).not.toMatch(/"diagnosis(?:Status|_status)?"\s*:/u);
    });
  });

  it.each([
    "טיפול רגשי",
    "מנתח/ת התנהגות",
    "חינוך (חינוך מיוחד)",
  ])("returns age-appropriate approved recommendations for %s", async (profession) => {
    actorProfession = profession;
    const questionnaire = getLibraryProfessionQuestionnaire(profession);
    const domain = questionnaire.categories[0];
    const question = domain.questions[0];
    await withServer(async (baseUrl) => {
      const created = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = (await created.json()).child.id;
      children[0].age = 9;

      const profileResponse = await request(baseUrl, `/school-clinic/children/${childId}/professional-profile`, {
        method: "PUT",
        body: JSON.stringify({
          content: {
            diagnosis: "",
            diagnosisStatus: "none",
            selectedDomainIds: [domain.id],
            background: "השתתפות בלמידה ובפעילות היומיומית",
            answers: { [question.id]: [question.options[0]] },
            notes: {},
            strengths: "משתף/ת פעולה עם תמיכה מותאמת",
            adaptations: "הוראות קצרות וברורות",
          },
        }),
      });
      const profileBody = await profileResponse.json();
      expect(profileResponse.status, JSON.stringify(profileBody)).toBe(200);

      const profileId = "00000000-0000-4000-8000-000000000001";
      childProfiles[0].id = profileId;
      const response = await request(baseUrl, `/school-clinic/children/${childId}/ieps/recommend-goals`, {
        method: "POST",
        body: JSON.stringify({ profileId }),
      });
      const body = await response.json();
      const approvedText = new Set(getApprovedClinicalGoals(profession, 9)
        .map((goal) => normalizeApprovedGoalText(
          goal.overarching_goal || goal.base_goal,
        )));

      expect(response.status).toBe(200);
      expect(body.recommendations.length).toBeGreaterThanOrEqual(3);
      expect(body.recommendations.length).toBeLessThanOrEqual(6);
      expect(
        body.recommendations.every((goal: Row) =>
          approvedText.has(normalizeApprovedGoalText(goal.description)),
        ),
        JSON.stringify(body.recommendations),
      ).toBe(true);
      expect(body.recommendations.some((goal: Row) =>
        Array.isArray(goal.suggestedObjectives) && goal.suggestedObjectives.length > 0,
      )).toBe(true);
    });
  });

  it("does not let a therapist without an active child assignment save a clinical profile", async () => {
    await withServer(async (baseUrl) => {
      const created = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({
          ...childBody(),
          assignments: [{ therapistId: "tm-2", role: "מובילה", startDate: "2026-09-01" }],
        }),
      });
      const childId = (await created.json()).child.id;
      mocks.userId = "tm-3";

      const response = await request(baseUrl, `/school-clinic/children/${childId}/professional-profile`, {
        method: "PUT",
        body: JSON.stringify({ content: { strengths: "לא אמור להישמר" } }),
      });

      expect(response.status).toBe(403);
      expect(childProfiles).toHaveLength(0);
    });
  });

  it("appends parent conversations to organization history without reading private-patient data", async () => {
    await withServer(async (baseUrl) => {
      const created = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = (await created.json()).child.id;

      const first = await request(baseUrl, `/school-clinic/children/${childId}/parent-conversation`, {
        method: "POST",
        body: JSON.stringify({
          conversationDate: "2026-09-20",
          method: "phone",
          notes: "המשפחה דיווחה על שיפור בהתארגנות הבוקר.",
        }),
      });
      mocks.userId = "tm-2";
      const second = await request(baseUrl, `/school-clinic/children/${childId}/parent-conversation`, {
        method: "POST",
        body: JSON.stringify({
          conversationDate: "2026-09-24",
          method: "in_person",
          notes: "סוכם להמשיך בתרגול קצר בבית.",
        }),
      });
      const historyResponse = await request(baseUrl, `/school-clinic/children/${childId}/parent-conversation`);
      const history = await historyResponse.json();

      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      expect(historyResponse.status).toBe(200);
      expect(parentConversations).toHaveLength(2);
      expect(history.conversations).toHaveLength(1);
      expect(history.conversations.map((conversation: Row) => conversation.notes)).toEqual([
        "סוכם להמשיך בתרגול קצר בבית.",
      ]);
      expect(history.conversations.every((conversation: Row) => conversation.authorId === "tm-2")).toBe(true);
      expect(tableReads).toContain("school_clinic_parent_conversations");
      expect(tableReads).not.toContain("ai_reports");
      expect(tableReads).not.toContain("children");
      expect(tableReads).not.toContain("child_files");
    });
  });

  it("exposes organization report retry only to its author", async () => {
    await withServer(async (baseUrl) => {
      const created = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = (await created.json()).child.id;
      organizationReports.push(
        {
          id: "report-owner",
          organization_id: organizationId,
          child_id: childId,
          therapist_id: "tm-1",
          type: "summary",
          title: "סיכום טיפול",
          content: { summary: "סיכום תיק" },
          therapist_profession: "ריפוי בעיסוק",
          created_at: "2026-09-24T10:00:00.000Z",
          document_storage_path: `${organizationId}/${childId}/reports/report-owner.docx`,
          document_file_name: "סיכום טיפול.docx",
        },
        {
          id: "report-other",
          organization_id: organizationId,
          child_id: childId,
          therapist_id: "tm-2",
          type: "progress",
          title: "עדכון להורים",
          content: { summary: "עדכון תיק" },
          therapist_profession: "קלינאות תקשורת",
          created_at: "2026-09-23T10:00:00.000Z",
          document_storage_path: `${organizationId}/${childId}/reports/report-other.docx`,
          document_file_name: "עדכון להורים.docx",
        },
      );
      organizationDocumentDeliveries.push({
        id: "delivery-owner",
        organization_id: organizationId,
        report_id: "report-owner",
        child_id: childId,
        therapist_id: "tm-1",
        status: "failed",
        sent_at: null,
        token_expires_at: null,
        attempts: 3,
      });

      const response = await request(baseUrl, `/school-clinic/children/${childId}/reports`);
      const body = await response.json();
      const authorReport = body.reports.find((report: Row) => report.id === "report-owner");
      const otherReport = body.reports.find((report: Row) => report.id === "report-other");

      expect(response.status).toBe(200);
      expect(authorReport).toMatchObject({
        documentReady: true,
        canRetryDelivery: true,
        delivery: { status: "failed", attemptCount: 3 },
      });
      expect(otherReport).toMatchObject({
        documentReady: true,
        canRetryDelivery: false,
        delivery: null,
      });
      expect(tableReads).toContain("school_clinic_reports");
      expect(tableReads).not.toContain("ai_reports");
      expect(tableReads).not.toContain("children");
      expect(tableReads).not.toContain("child_files");
    });
  });

  it("prevents report uploads from crossing the organization deletion gate", async () => {
    await withServer(async (baseUrl) => {
      const created = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = (await created.json()).child.id;
      sessions.push({
        id: "summary-evidence-session",
        organization_id: organizationId,
        child_id: childId,
        therapist_id: mocks.userId,
        session_date: "2026-11-17",
        note: "תיעוד מפגש",
        form_data: {},
      });

      let finishGeneration!: (value: Record<string, any>) => void;
      mocks.callOpenAIWithRetry.mockReturnValue(new Promise((resolve) => {
        finishGeneration = resolve;
      }));

      const generationRequest = request(
        baseUrl,
        `/school-clinic/children/${childId}/reports`,
        { method: "POST", body: JSON.stringify({ type: "summary" }) },
      );
      for (let attempt = 0; attempt < 50 && mocks.callOpenAIWithRetry.mock.calls.length === 0; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(mocks.callOpenAIWithRetry).toHaveBeenCalledTimes(1);
      expect(mocks.callOpenAIWithRetry.mock.calls[0]?.[5]?.usageContext).toEqual({
        therapistId: mocks.userId,
        childId,
        taskType: "organization_treatment_summary",
      });
      expect(organizationDocumentWorkCount).toBe(1);

      const admin = mocks.createClient("https://supabase.test", "service-key");
      const earlyDelete = await admin.rpc("begin_school_clinic_organization_deletion", {
        p_organization_id: organizationId,
        p_admin_id: "tm-admin",
      });
      expect(earlyDelete).toEqual({ data: false, error: null });
      expect(organizationDeletionInProgress).toBe(false);

      finishGeneration({
        summary: "סיכום מבוסס תיעוד",
        progress: "התקדמות מתועדת",
        strengths_and_successes: ["השתתפות בפעילות"],
        recommendations: ["המשך תרגול"],
      });
      const completedReport = await generationRequest;
      expect(completedReport.status).toBe(201);
      expect(mocks.uploadOrganizationReport).toHaveBeenCalledTimes(1);
      expect(organizationDocumentWorkCount).toBe(0);

      const deletionStarted = await admin.rpc("begin_school_clinic_organization_deletion", {
        p_organization_id: organizationId,
        p_admin_id: "tm-admin",
      });
      expect(deletionStarted).toEqual({ data: true, error: null });

      const blockedReport = await request(
        baseUrl,
        `/school-clinic/children/${childId}/reports`,
        { method: "POST", body: JSON.stringify({ type: "summary" }) },
      );
      expect(blockedReport.status).toBe(409);
      expect(await blockedReport.json()).toMatchObject({
        code: "organization_deletion_in_progress",
      });
      expect(mocks.callOpenAIWithRetry).toHaveBeenCalledTimes(1);
      expect(mocks.uploadOrganizationReport).toHaveBeenCalledTimes(1);

      await admin.rpc("finish_school_clinic_organization_deletion", {
        p_organization_id: organizationId,
        p_admin_id: "tm-admin",
      });
    });
  });

  it("blocks organization reports without documented sessions before calling AI", async () => {
    await withServer(async (baseUrl) => {
      const created = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = (await created.json()).child.id;

      const response = await request(
        baseUrl,
        `/school-clinic/children/${childId}/reports`,
        { method: "POST", body: JSON.stringify({ type: "summary" }) },
      );

      expect(response.status).toBe(422);
      expect(await response.json()).toMatchObject({
        code: "organization_summary_requires_documented_session",
      });
      expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
    });
  });

  it("returns a server error for organization report provider failures", async () => {
    await withServer(async (baseUrl) => {
      const created = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = (await created.json()).child.id;
      sessions.push({
        id: "summary-provider-error-session",
        organization_id: organizationId,
        child_id: childId,
        therapist_id: mocks.userId,
        session_date: "2026-11-18",
        note: "תיעוד סינתטי לבדיקת תקלה",
        form_data: {},
      });
      mocks.callOpenAIWithRetry.mockRejectedValueOnce(
        new AiGenerationError({ statusCode: 503, errorCode: "provider_unavailable" }),
      );

      const response = await request(
        baseUrl,
        `/school-clinic/children/${childId}/reports`,
        { method: "POST", body: JSON.stringify({ type: "summary" }) },
      );
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ code: "provider_unavailable" });
    });
  });

  it.each(["summary", "parent_snapshot"] as const)(
    "fails closed for an organization %s when its session evidence query returns an error",
    async (type) => {
      await withServer(async (baseUrl) => {
        const created = await request(baseUrl, "/school-clinic/children", {
          method: "POST",
          body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
        });
        const childId = (await created.json()).child.id;
        sessions.push({
          id: "organization-session-evidence-error",
          organization_id: organizationId,
          child_id: childId,
          therapist_id: mocks.userId,
          session_date: "2026-11-20",
          note: "תיעוד מפגש",
          form_data: {},
        });
        organizationSessionEvidenceError = {
          message: "simulated session evidence query failure",
          code: "XX000",
        };

        const response = await request(baseUrl, `/school-clinic/children/${childId}/reports`, {
          method: "POST",
          body: JSON.stringify({ type }),
        });

        expect(response.status).toBe(503);
        expect(await response.json()).toMatchObject({
          code: "organization_session_evidence_unavailable",
        });
        expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
      });
    },
  );

  it.each(["summary", "parent_snapshot"] as const)(
    "fails closed for an organization %s when its session evidence query throws",
    async (type) => {
      await withServer(async (baseUrl) => {
        const created = await request(baseUrl, "/school-clinic/children", {
          method: "POST",
          body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
        });
        const childId = (await created.json()).child.id;
        sessions.push({
          id: "organization-session-evidence-rejection",
          organization_id: organizationId,
          child_id: childId,
          therapist_id: mocks.userId,
          session_date: "2026-11-20",
          note: "תיעוד מפגש",
          form_data: {},
        });
        organizationSessionEvidenceReject = new Error("simulated session evidence rejection");

        const response = await request(baseUrl, `/school-clinic/children/${childId}/reports`, {
          method: "POST",
          body: JSON.stringify({ type }),
        });

        expect(response.status).toBe(503);
        expect(await response.json()).toMatchObject({
          code: "organization_session_evidence_unavailable",
        });
        expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
      });
    },
  );

  it.each(["summary", "parent_snapshot"] as const)(
    "rejects an incomplete organization %s evidence page before calling AI",
    async (type) => {
      await withServer(async (baseUrl) => {
        const created = await request(baseUrl, "/school-clinic/children", {
          method: "POST",
          body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
        });
        const childId = (await created.json()).child.id;
        sessions.push({
          id: "organization-incomplete-session-evidence",
          organization_id: organizationId,
          child_id: childId,
          therapist_id: mocks.userId,
          session_date: "2026-11-20",
          note: "תיעוד מפגש",
          form_data: {},
        });
        organizationSessionEvidenceCount = 1001;

        const response = await request(baseUrl, `/school-clinic/children/${childId}/reports`, {
          method: "POST",
          body: JSON.stringify({ type }),
        });

        expect(response.status).toBe(503);
        expect(await response.json()).toMatchObject({
          code: "organization_session_evidence_incomplete",
        });
        expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
      });
    },
  );

  it.each([1, 2])(
    "allows an organization summary with %i documented session(s) without longitudinal claims",
    async (sessionCount) => {
      await withServer(async (baseUrl) => {
        const created = await request(baseUrl, "/school-clinic/children", {
          method: "POST",
          body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
        });
        const childId = (await created.json()).child.id;
        for (let index = 0; index < sessionCount; index += 1) {
          sessions.push({
            id: `organization-summary-session-${index + 1}`,
            organization_id: organizationId,
            child_id: childId,
            therapist_id: mocks.userId,
            session_date: `2026-11-${String(20 - index).padStart(2, "0")}`,
            note: `תיעוד מפגש ${index + 1}`,
            form_data: {},
          });
        }
        mocks.callOpenAIWithRetry.mockResolvedValue({
          summary: "סיכום קצר המבוסס על התיעוד",
          progress: "תיאור המפגשים בלבד",
          strengths_and_successes: [],
          recommendations: [],
        });

        const response = await request(
          baseUrl,
          `/school-clinic/children/${childId}/reports`,
          { method: "POST", body: JSON.stringify({ type: "summary" }) },
        );

        expect(response.status).toBe(201);
        expect(mocks.callOpenAIWithRetry).toHaveBeenCalledTimes(1);
        const [systemPrompt, userPrompt] = mocks.callOpenAIWithRetry.mock.calls[0];
        expect(systemPrompt).toContain(
          `Only ${sessionCount} documented session(s) are available.`,
        );
        expect(systemPrompt).toContain("Do not infer a longitudinal trend");
        expect(userPrompt).toContain(`"documentedSessionCount":${sessionCount}`);
      });
    },
  );

  it("records child-scoped usage for an organization parent update", async () => {
    await withServer(async (baseUrl) => {
      const created = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = (await created.json()).child.id;
      sessions.push({
        id: "parent-evidence-session",
        organization_id: organizationId,
        child_id: childId,
        therapist_id: mocks.userId,
        session_date: "2026-11-17",
        note: "תיעוד מפגש",
        form_data: {},
      });
      mocks.callOpenAIWithRetry.mockResolvedValue({
        summary: "עדכון להורים",
        progress: "תוכן בדיקה",
        strengths_and_successes: [],
        recommendations: [],
      });

      const response = await request(
        baseUrl,
        `/school-clinic/children/${childId}/reports`,
        { method: "POST", body: JSON.stringify({ type: "parent_snapshot" }) },
      );

      expect(response.status).toBe(201);
      expect(mocks.callOpenAIWithRetry.mock.calls[0]?.[5]?.usageContext).toEqual({
        therapistId: mocks.userId,
        childId,
        taskType: "organization_parent_update",
      });
      expect(JSON.stringify(mocks.callOpenAIWithRetry.mock.calls[0]?.[5]?.usageContext))
        .not.toContain("PRIVATE");
    });
  });

  it("allows only an organization manager to create an organization patient", async () => {
    await withServer(async (baseUrl) => {
      mocks.userId = "tm-2";
      const response = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        error: "רק מנהל/ת הארגון יכול/ה להוסיף מטופל/ת ולשייך אותו לצוות",
      });
      expect(children).toHaveLength(0);
    });
  });

  it("creates and edits a child with two therapists and exactly one lead", async () => {
    await withServer(async (baseUrl) => {
      const createdResponse = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      expect(createdResponse.status).toBe(201);
      const childId = children[0].id;
      expect(children[0]).toMatchObject({
        active_track: "ecological_tala",
        active_track_manually_set: false,
      });
      expect(assignments.filter((row) => row.child_id === childId && row.status === "פעילה")).toHaveLength(2);
      expect(assignments.filter((row) => row.child_id === childId && row.status === "פעילה" && row.role === "מובילה")).toHaveLength(1);

      const editedResponse = await request(baseUrl, `/school-clinic/children/${childId}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...childBody("ילד בדיקה מעודכן"),
          assignments: [
            { therapistId: "tm-1", role: "מטפלת נוספת", startDate: "2026-09-01" },
            { therapistId: "tm-2", role: "מובילה", startDate: "2026-09-01" },
          ],
        }),
      });
      expect(editedResponse.status, JSON.stringify(await editedResponse.json())).toBe(200);
      expect(children[0]).toMatchObject({
        active_track: "ecological_tala",
        active_track_manually_set: false,
      });
      const active = assignments.filter((row) => row.child_id === childId && row.status === "פעילה");
      expect(active.filter((row) => row.role === "מובילה")).toHaveLength(1);
      expect(["tm-2", "tm-3"]).toContain(active.filter((row) => row.role === "מובילה")[0].therapist_id);

      const switchedResponse = await request(baseUrl, `/school-clinic/children/${childId}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...childBody("ילד בדיקה מעודכן"),
          activeTrack: "tachi",
          activeTrackManuallySet: true,
          assignments: [
            { therapistId: "tm-1", role: "מטפלת נוספת", startDate: "2026-09-01" },
            { therapistId: "tm-2", role: "מובילה", startDate: "2026-09-01" },
          ],
        }),
      });
      expect(switchedResponse.status).toBe(200);
      expect(children[0]).toMatchObject({ active_track: "tachi", active_track_manually_set: true });
    });
  });

  it("updates child details without replacing existing team assignments when assignments are omitted", async () => {
    await withServer(async (baseUrl) => {
      const createdResponse = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      expect(createdResponse.status).toBe(201);
      const childId = children[0].id;
      const existingAssignments = assignments
        .filter((row) => row.child_id === childId)
        .map((row) => ({ ...row }));
      const assignmentWritesBeforeEdit = assignmentRpcCalls;

      const response = await request(baseUrl, `/school-clinic/children/${childId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: "פרטים מעודכנים",
          age: 9,
          className: "גן ב׳",
          status: "פעיל",
        }),
      });

      expect(response.status, JSON.stringify(await response.json())).toBe(200);
      expect(children[0]).toMatchObject({
        name: "פרטים מעודכנים",
        age: 9,
        class_name: "גן ב׳",
        status: "פעיל",
      });
      expect(assignmentRpcCalls).toBe(assignmentWritesBeforeEdit);
      expect(assignments.filter((row) => row.child_id === childId)).toEqual(existingAssignments);
    });
  });

  it("keeps organization child detail updates manager-only", async () => {
    await withServer(async (baseUrl) => {
      const createdResponse = await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      expect(createdResponse.status).toBe(201);
      const childId = children[0].id;
      const assignmentsBeforeEdit = assignments
        .filter((row) => row.child_id === childId)
        .map((row) => ({ ...row }));
      mocks.userId = "tm-2";

      const response = await request(baseUrl, `/school-clinic/children/${childId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: "עדכון לא מורשה",
          age: 9,
          className: "גן ב׳",
          status: "פעיל",
        }),
      });

      expect(response.status).toBe(403);
      expect(children[0].name).toBe("ילד בדיקה");
      expect(assignments.filter((row) => row.child_id === childId)).toEqual(assignmentsBeforeEdit);
      expect(assignmentRpcCalls).toBe(1);
    });
  });

  it("allows a new session only for an actively assigned therapist", async () => {
    await withServer(async (baseUrl) => {
      await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = children[0].id;

      const [firstResponse, secondResponse] = await Promise.all([
        request(baseUrl, `/school-clinic/children/${childId}`, {
          method: "PATCH",
          body: JSON.stringify({
            ...childBody("עדכון ראשון"),
            assignments: [
              { therapistId: "tm-2", role: "מובילה", startDate: "2026-09-15" },
              { therapistId: "tm-1", role: "מטפלת נוספת", startDate: "2026-09-15" },
            ],
          }),
        }),
        request(baseUrl, `/school-clinic/children/${childId}`, {
          method: "PATCH",
          body: JSON.stringify({
            ...childBody("עדכון שני"),
            assignments: [
              { therapistId: "tm-3", role: "מובילה", startDate: "2026-09-15" },
              { therapistId: "tm-1", role: "מטפלת נוספת", startDate: "2026-09-15" },
            ],
          }),
        }),
      ]);

      expect(
        [firstResponse.status, secondResponse.status].sort(),
        JSON.stringify(await Promise.all([firstResponse.clone().json(), secondResponse.clone().json()])),
      ).toEqual([200, 200]);
      expect(assignmentRpcCalls).toBe(3);
      const active = assignments.filter((row) => row.child_id === childId && row.status === "פעילה");
      expect(active.filter((row) => row.role === "מובילה")).toHaveLength(1);
      expect(["tm-2", "tm-3"]).toContain(active.filter((row) => row.role === "מובילה")[0].therapist_id);
    });
  });

  it("allows a new session only for an actively assigned therapist", async () => {
    await withServer(async (baseUrl) => {
      await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = children[0].id;

      mocks.userId = "tm-2";
      const assignedResponse = await request(baseUrl, `/school-clinic/children/${childId}/sessions`, {
        method: "POST",
        body: JSON.stringify({ note: "סיכום של המטפלת המשויכת", type: "קלינאות תקשורת" }),
      });
      expect(assignedResponse.status).toBe(201);
      expect(sessions[0]).toMatchObject({ child_id: childId, therapist_id: "tm-2" });

      mocks.userId = "tm-1";
      const managerAssignedResponse = await request(baseUrl, `/school-clinic/children/${childId}/sessions`, {
        method: "POST",
        body: JSON.stringify({ note: "סיכום של מנהלת הארגון המשויכת", type: "ריפוי בעיסוק" }),
      });
      expect(managerAssignedResponse.status).toBe(201);
      expect(sessions[1]).toMatchObject({ child_id: childId, therapist_id: "tm-1" });

      mocks.userId = "tm-3";
      const unassignedResponse = await request(baseUrl, `/school-clinic/children/${childId}/sessions`, {
        method: "POST",
        body: JSON.stringify({ note: "ניסיון של מטפלת שאינה משויכת" }),
      });
      expect(unassignedResponse.status).toBe(403);
      expect(sessions).toHaveLength(2);
    });
  });

  it("returns read-only child actions when a manager reviews another therapist's child", async () => {
    await withServer(async (baseUrl) => {
      await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({
          ...childBody("ילד של מטפלת שלוש"),
          assignments: [{ therapistId: "tm-3", role: "מובילה", startDate: "2026-09-01" }],
        }),
      });
      const childId = children[0].id;

      const response = await request(
        baseUrl,
        `/school-clinic/workspace?organization_id=${organizationId}&child_id=${childId}`,
        { method: "GET" },
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.currentUserId).toBe("tm-1");
      expect(body.currentUserRole).toBe("manager");
      expect(body.childActions).toEqual({
        canRecordSession: false,
        canAddNote: true,
        canAddObservation: true,
        canManageIep: true,
        canEditOwnProfile: false,
      });

      const restrictedSessionResponse = await request(baseUrl, `/school-clinic/children/${childId}/sessions`, {
        method: "POST",
        body: JSON.stringify({ note: "ניסיון תיעוד של מנהלת ללא שיוך" }),
      });
      expect(restrictedSessionResponse.status).toBe(403);
      expect(sessions).toHaveLength(0);

      const managerNoteResponse = await request(baseUrl, `/school-clinic/children/${childId}/notes`, {
        method: "POST",
        body: JSON.stringify({ body: "הערת צוות של מנהלת הארגון" }),
      });
      expect(managerNoteResponse.status).toBe(201);
      expect(notes).toEqual([
        expect.objectContaining({
          child_id: childId,
          author_id: "tm-1",
          body: "הערת צוות של מנהלת הארגון",
        }),
      ]);

      const workspaceResponse = await request(
        baseUrl,
        `/school-clinic/workspace?organization_id=${organizationId}&child_id=${childId}`,
        { method: "GET" },
      );
      const workspaceBody = await workspaceResponse.json();
      expect(workspaceBody.notes).toEqual([
        expect.objectContaining({
          childId,
          authorId: "tm-1",
          authorName: "מטפלת אחת",
          body: "הערת צוות של מנהלת הארגון",
        }),
      ]);
    });
  });

  it("saves the organization IEP school year and period on the active record", async () => {
    await withServer(async (baseUrl) => {
      await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = children[0].id;
      ieps.push({
        id: "organization-iep-1",
        organization_id: organizationId,
        child_id: childId,
        school_year: "2026–2027",
        period: "beginning",
        is_active: true,
        content: { summary: "תוכנית מקורית" },
      });

      const response = await request(
        baseUrl,
        `/school-clinic/children/${childId}/ieps/organization-iep-1?organization_id=${organizationId}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            schoolYear: "2027–2028",
            period: "mid",
            content: { summary: "תוכנית מעודכנת" },
          }),
        },
      );

      expect(response.status).toBe(200);
      expect(ieps[0]).toMatchObject({
        school_year: "2027–2028",
        period: "mid",
        content: { summary: "תוכנית מעודכנת" },
      });
    });
  });

  it.each([
    {
      therapistProfession: "ריפוי בעיסוק",
      bankProfession: "ריפוי בעיסוק",
      ownGoal: "מטרה מאושרת לריפוי בעיסוק",
      otherProfession: "קלינאית תקשורת",
      otherGoal: "מטרה זרה מקלינאות תקשורת",
    },
    {
      therapistProfession: "קלינאות תקשורת",
      bankProfession: "קלינאית תקשורת",
      ownGoal: "מטרה מאושרת לקלינאות תקשורת",
      otherProfession: "ריפוי בעיסוק",
      otherGoal: "מטרה זרה מריפוי בעיסוק",
    },
    {
      therapistProfession: "פיזיותרפיה",
      bankProfession: "פיזיותרפיה",
      ownGoal: "מטרה מאושרת לפיזיותרפיה",
      otherProfession: "ריפוי בעיסוק",
      otherGoal: "מטרה זרה מריפוי בעיסוק",
    },
  ])(
    "recommends only current, age-matched $therapistProfession goal-bank entries",
    async ({ therapistProfession, bankProfession, ownGoal, otherProfession, otherGoal }) => {
      await withServer(async (baseUrl) => {
        const childId = "child-iep-recommendations";
        const profileId = "00000000-0000-4000-8000-000000000099";
        const selectedDomain = getLibraryProfessionQuestionnaire(therapistProfession).categories[0];
        const selectedQuestion = selectedDomain.questions[0];
        children.push({
          id: childId,
          organization_id: organizationId,
          name: "ילד מהתיק הארגוני",
          age: 8,
          class_name: "ג׳2",
          status: "פעיל",
        });
        assignments.push({
          id: "assignment-iep-recommendations",
          organization_id: organizationId,
          child_id: childId,
          therapist_id: "tm-2",
          role: "מובילה",
          status: "פעילה",
        });
        childProfiles.push({
          id: profileId,
          organization_id: organizationId,
          child_id: childId,
          therapist_id: "tm-2",
          profession: therapistProfession,
          content: {
            diagnosis: "אבחנה מתוך הפרופיל הארגוני",
            diagnosisStatus: "in_evaluation",
            background: "רקע ייחודי מתוך הפרופיל הארגוני",
            selectedDomainIds: [selectedDomain.id],
            answers: { [selectedQuestion.id]: [selectedQuestion.options[0]] },
            notes: {
              [selectedDomain.id]: [
                "הרחבה קלינית ייחודית של המטפלת בתחום",
                `[question-note:${selectedQuestion.id}]`,
                `שאלה: ${selectedQuestion.text}`,
                "הערה ייחודית לשאלה שנבחרה",
                "[/question-note]",
              ].join("\n"),
            },
            strengths: "חוזקה מתוך הפרופיל הארגוני",
            adaptations: "התאמה מתוך הפרופיל הארגוני",
          },
        });
        childProfiles.push({
          id: "00000000-0000-4000-8000-000000000098",
          organization_id: organizationId,
          child_id: childId,
          therapist_id: "tm-1",
          profession: "ריפוי בעיסוק",
          content: {
            diagnosis: "",
            background: "פרופיל אחר שלא נבחר",
            answers: { private_domain: ["אין לכלול תשובה מפרופיל אחר"] },
            notes: {},
            strengths: "",
            adaptations: "",
          },
        });
        observations.push(
          {
            organization_id: organizationId,
            child_id: childId,
            author_id: "tm-2",
            location: "מעברים",
            description: "מתקשה במעבר בין פעילויות",
          },
          {
            organization_id: organizationId,
            child_id: childId,
            author_id: "tm-1",
            location: "חצר",
            description: "קושי בחצר",
          },
        );
        goalBankRows.push(
          {
            id: "bank-1",
            profession: bankProfession,
            category: "תחום מתאים",
            base_goal: ownGoal,
            age_min: 6,
            age_max: 10,
          },
          {
            id: "bank-2",
            profession: bankProfession,
            category: "תחום לא מתאים לגיל",
            base_goal: "מטרה שאינה מתאימה לגיל שמונה",
            age_min: 9,
            age_max: 12,
          },
          {
            id: "bank-3",
            profession: bankProfession,
            category: "תחום מחוץ לטווח הגיל",
            base_goal: "מטרה שגיל שמונה כבר עבר את טווח הגיל שלה",
            age_min: 3,
            age_max: 7,
          },
          {
            id: "bank-other",
            profession: otherProfession,
            category: "תחום מקצוע אחר",
            base_goal: otherGoal,
            age_min: 6,
            age_max: 10,
          },
        );
        tableReads.length = 0;
        mocks.callOpenAIWithRetry.mockResolvedValue({
          recommendations: [{ bank_index: 1 }],
        });

        const response = await request(
          baseUrl,
          `/school-clinic/children/${childId}/ieps/recommend-goals`,
          {
            method: "POST",
            body: JSON.stringify({ profileId }),
          },
        );
        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.recommendations).toHaveLength(3);
      const allowedDescriptions = new Set([
        ownGoal,
        ...getApprovedClinicalGoals(therapistProfession, 8).map((goal) =>
          goal.overarching_goal || goal.base_goal,
        ),
      ].map(normalizeApprovedGoalText));
        expect(
          body.recommendations.every((goal: Row) =>
            allowedDescriptions.has(normalizeApprovedGoalText(goal.description)),
          ),
          JSON.stringify(body.recommendations),
        ).toBe(true);
        expect(body.recommendations.map((goal: Row) => goal.id))
          .not.toEqual(expect.arrayContaining(["bank-2", "bank-3", "bank-other"]));
        expect(body.difficultyEnvironments).toEqual(["transitions"]);
        expect(mocks.callOpenAIWithRetry).toHaveBeenCalledOnce();
        const prompt = mocks.callOpenAIWithRetry.mock.calls[0]?.[1] as string;
        expect(prompt).toContain("רקע ייחודי מתוך הפרופיל הארגוני");
        expect(prompt).toContain("חוזקה מתוך הפרופיל הארגוני");
        expect(prompt).toContain("הרחבה קלינית ייחודית של המטפלת בתחום");
        expect(prompt).toContain("הערה ייחודית לשאלה שנבחרה");
        expect(prompt).toContain("Give full clinical weight to every therapist-authored domain expansion and question-specific note");
        expect(prompt).not.toContain("אין לכלול תשובה מפרופיל אחר");
        expect(mocks.callOpenAIWithRetry.mock.calls[0]?.[2]?.responseFormat).toMatchObject({
          type: "json_schema",
          json_schema: { strict: true },
        });
        expect(tableReads).toContain("school_clinic_children");
        expect(tableReads).toContain("school_clinic_child_profiles");
        expect(tableReads).toContain("goal_bank");
        expect(tableReads).not.toContain("children");
        expect(tableReads).not.toContain("sessions");
        expect(tableReads).not.toContain("ai_reports");
      });
    },
  );

  it("excludes age-limited goal-bank entries when an organization child's age is unknown", async () => {
    await withServer(async (baseUrl) => {
      const childId = "child-iep-unknown-age";
      const profileId = "00000000-0000-4000-8000-000000000097";
      const selectedDomain = getLibraryProfessionQuestionnaire("ריפוי בעיסוק").categories[0];
      const selectedQuestion = selectedDomain.questions[0];
      children.push({
        id: childId,
        organization_id: organizationId,
        name: "ילד ללא גיל",
        age: null,
        class_name: "ג׳2",
        status: "פעיל",
      });
      assignments.push({
        id: "assignment-iep-unknown-age",
        organization_id: organizationId,
        child_id: childId,
        therapist_id: "tm-1",
        role: "מובילה",
        status: "פעילה",
      });
      childProfiles.push({
        id: profileId,
        organization_id: organizationId,
        child_id: childId,
        therapist_id: "tm-1",
        profession: "ריפוי בעיסוק",
        content: {
          diagnosis: "",
          diagnosisStatus: "none",
          background: "תפקוד במעברים",
          selectedDomainIds: [selectedDomain.id],
          answers: { [selectedQuestion.id]: [selectedQuestion.options[0]] },
          notes: {},
          strengths: "",
          adaptations: "",
        },
      });
      goalBankRows.push(
        {
          profession: "ריפוי בעיסוק",
          category: "מטרה ללא הגבלת גיל",
          base_goal: "מטרה מתאימה ללא גיל ידוע",
          age_min: null,
          age_max: null,
        },
        {
          profession: "ריפוי בעיסוק",
          category: "תחום מוגבל",
          base_goal: "מטרה עם גיל מינימלי",
          age_min: 6,
          age_max: null,
        },
        {
          profession: "ריפוי בעיסוק",
          category: "תחום מוגבל",
          base_goal: "מטרה עם גיל מקסימלי",
          age_min: null,
          age_max: 10,
        },
        {
          profession: "ריפוי בעיסוק",
          category: "תחום מוגבל",
          base_goal: "מטרה עם טווח גיל",
          age_min: 6,
          age_max: 10,
        },
      );
      mocks.callOpenAIWithRetry.mockResolvedValue({
        recommendations: [
          { bank_index: 1, description: "מטרה מתאימה ללא גיל ידוע", profession: "ריפוי בעיסוק" },
        ],
      });

      const response = await request(
        baseUrl,
        `/school-clinic/children/${childId}/ieps/recommend-goals`,
        {
          method: "POST",
          body: JSON.stringify({ profileId }),
        },
      );
      const body = await response.json();
      expect(response.status).toBe(200);
      expect(body.recommendations).toEqual([]);
      expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
    });
  });

  it("keeps organization IEP draft collection out of private patient tables and rejects a foreign goal", async () => {
    await withServer(async (baseUrl) => {
      await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = children[0].id;
      const profileId = "00000000-0000-4000-8000-000000000099";
      const selectedDomain = getLibraryProfessionQuestionnaire("ריפוי בעיסוק").categories[0];
      const selectedQuestion = selectedDomain.questions[0];
      childProfiles.push({
        id: profileId,
        organization_id: organizationId,
        child_id: childId,
        therapist_id: "tm-1",
        profession: "ריפוי בעיסוק",
        content: {
          diagnosis: "",
          background: "תפקוד במעברים",
          selectedDomainIds: [selectedDomain.id],
          answers: { [selectedQuestion.id]: [selectedQuestion.options[0]] },
          notes: {},
          strengths: "",
          adaptations: "",
        },
      });
      const foreignGoalId = "00000000-0000-4000-8000-000000000001";
      goals.push({
        id: foreignGoalId,
        organization_id: otherOrganizationId,
        child_id: childId,
        title: "מטרה מארגון אחר",
        category: "עצמאות",
      });
      tableReads.length = 0;

      const started = await request(
        baseUrl,
        `/school-clinic/children/${childId}/ieps/draft?organization_id=${organizationId}`,
        {
          method: "POST",
          body: JSON.stringify({
            profileId,
            schoolYear: "2026–2027",
            period: "beginning",
            goalIds: [foreignGoalId],
          }),
        },
      );
      const startedBody = await started.json();
      expect(started.status, JSON.stringify(startedBody)).toBe(202);
      const { jobId } = startedBody as { jobId: string };

      let job: Record<string, any> = {};
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const response = await request(
          baseUrl,
          `/school-clinic/iep-draft-jobs/${jobId}?organization_id=${organizationId}`,
          { method: "GET" },
        );
        job = await response.json();
        if (job.stage === "error") break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      expect(job.stage).toBe("error");
      expect(job.error).toContain("אחת המטרות שנבחרו");
      expect(tableReads).toContain("school_clinic_children");
      expect(tableReads).toContain("school_clinic_goals");
      expect(tableReads).toContain("school_clinic_observations");
      expect(tableReads).toContain("school_clinic_sessions");
      expect(tableReads).toContain("school_clinic_notes");
      expect(tableReads).toContain("school_clinic_ieps");
      expect(tableReads).not.toContain("children");
      expect(tableReads).not.toContain("sessions");
      expect(tableReads).not.toContain("ai_reports");
    });
  });

  it("returns only the therapist's organization-scoped source references with a completed IEP draft", async () => {
    await withServer(async (baseUrl) => {
      await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = children[0].id;
      const profileId = "00000000-0000-4000-8000-000000000099";
      const selectedDomain = getLibraryProfessionQuestionnaire("ריפוי בעיסוק").categories[0];
      const selectedQuestion = selectedDomain.questions[0];
      const goalId = "00000000-0000-4000-8000-000000000001";
      childProfiles.push({
        id: profileId,
        organization_id: organizationId,
        child_id: childId,
        therapist_id: "tm-2",
        profession: "ריפוי בעיסוק",
        content: {
          diagnosis: "",
          background: "תפקוד במעברים",
          selectedDomainIds: [selectedDomain.id],
          answers: { [selectedQuestion.id]: [selectedQuestion.options[0]] },
          notes: {},
          strengths: "",
          adaptations: "",
        },
      });
      expect(isOrganizationProfileComplete(childProfiles[0].content, "ריפוי בעיסוק"))
        .toBe(true);
      expect(children[0].age).toBe(8);
      goals.push({
        id: goalId,
        organization_id: organizationId,
        child_id: childId,
        title: "יבקש עזרה במעבר",
        category: "עצמאות",
      });
      observations.push({
        id: "org-observation-1",
        organization_id: organizationId,
        child_id: childId,
        observation_date: "2026-09-10",
        location: "כיתה",
        description: "נדרש תיווך במעבר בין פעילויות",
      });
      sessions.push({
        id: "org-session-1",
        organization_id: organizationId,
        child_id: childId,
        session_date: "2026-09-11",
        session_type: "ריפוי בעיסוק",
        note: "תרגול מעבר בעזרת לוח חזותי",
        form_data: {},
        therapist_id: "tm-2",
      });
      sessions.push({
        id: "coworker-session",
        organization_id: organizationId,
        child_id: childId,
        session_date: "2026-09-10",
        session_type: "ריפוי בעיסוק",
        note: "SESSION_FROM_COWORKER_DO_NOT_USE",
        form_data: {},
        therapist_id: "tm-1",
      });
      notes.push({
        id: "org-note-1",
        organization_id: organizationId,
        child_id: childId,
        author_id: "tm-2",
        created_at: "2026-09-12T10:00:00.000Z",
        body: "הצוות מדווח על שיפור במעברים",
      });
      notes.push({
        id: "coworker-note",
        organization_id: organizationId,
        child_id: childId,
        author_id: "tm-1",
        created_at: "2026-09-11T10:00:00.000Z",
        body: "NOTE_FROM_COWORKER_DO_NOT_USE",
      });
      notes.push({
        id: "foreign-note-1",
        organization_id: otherOrganizationId,
        child_id: childId,
        created_at: "2026-09-13T10:00:00.000Z",
        body: "הערה מארגון אחר שאסור להציג",
      });
      ieps.push({
        id: "org-iep-prior",
        organization_id: organizationId,
        child_id: childId,
        school_year: "2025–2026",
        period: "end",
        is_active: true,
        content: { summary: "תוכנית קודמת" },
      });
      mocks.callOpenAIWithRetry.mockResolvedValue({
        summary: "טיוטה מבוססת תיעוד ארגוני",
        strengths_and_successes: ["שיפור במעברים"],
        present_level: "נדרש תיווך במעברים",
        goals: [{ indicators: "4 מתוך 5", strategies: "לוח חזותי", timeline: "עד אמצע שנה" }],
        recommendations: ["המשך תמיכה"],
        parent_recommendations: [],
      });
      mocks.userId = "tm-2";

      const started = await request(
        baseUrl,
        `/school-clinic/children/${childId}/ieps/draft?organization_id=${organizationId}`,
        {
          method: "POST",
          body: JSON.stringify({
            profileId,
            schoolYear: "2026–2027",
            period: "beginning",
            goalIds: [goalId],
          }),
        },
      );
      const startedBody = await started.json();
      expect(started.status, JSON.stringify(startedBody)).toBe(202);
      const { jobId } = startedBody as { jobId: string };
      let job: Record<string, any> = {};
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const response = await request(
          baseUrl,
          `/school-clinic/iep-draft-jobs/${jobId}?organization_id=${organizationId}`,
          { method: "GET" },
        );
        job = await response.json();
        if (job.stage === "done" || job.stage === "error") break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      expect(job.stage).toBe("done");
      const [, , modelConfig, , , retry] = mocks.callOpenAIWithRetry.mock.calls[0];
      expect(modelConfig.model).toBe(getOpenAIQualityModel());
      expect(retry.usageContext).toEqual({
        therapistId: "tm-2",
        childId,
        taskType: "organization_iep_draft",
      });
      expect(job.draft.sourceSummary).toEqual({
        observations: [{
          id: "org-observation-1",
          date: "2026-09-10",
          location: "כיתה",
          excerpt: "נדרש תיווך במעבר בין פעילויות",
        }],
        sessions: [{
          id: "org-session-1",
          date: "2026-09-11",
          type: "ריפוי בעיסוק",
          excerpt: "תרגול מעבר בעזרת לוח חזותי",
        }],
        notes: [{
          id: "org-note-1",
          date: "2026-09-12",
          excerpt: "הצוות מדווח על שיפור במעברים",
        }],
        goals: [{ id: goalId, title: "יבקש עזרה במעבר", category: "עצמאות" }],
        suggestedGoals: [],
        priorPlan: { schoolYear: "2025–2026", period: "end" },
        professionalProfile: { id: profileId, profession: "ריפוי בעיסוק" },
      });
      expect(JSON.stringify(job.draft.sourceSummary)).not.toContain("הערה מארגון אחר");
      expect(JSON.stringify(job.draft.sourceSummary)).not.toContain("NOTE_FROM_COWORKER_DO_NOT_USE");
      expect(JSON.stringify(job.draft.sourceSummary)).not.toContain("SESSION_FROM_COWORKER_DO_NOT_USE");
      const prompt = mocks.callOpenAIWithRetry.mock.calls[0]?.[1] as string;
      expect(prompt).not.toContain("NOTE_FROM_COWORKER_DO_NOT_USE");
      expect(prompt).not.toContain("SESSION_FROM_COWORKER_DO_NOT_USE");
      expect(tableReads).toContain("school_clinic_observations");
      expect(tableReads).toContain("school_clinic_sessions");
      expect(tableReads).toContain("school_clinic_notes");
      expect(tableReads).toContain("school_clinic_ieps");
      expect(tableReads).not.toContain("children");
      expect(tableReads).not.toContain("sessions");
      expect(tableReads).not.toContain("ai_reports");
    });
  });

  it("blocks IEP draft requests from therapists without an active assignment", async () => {
    await withServer(async (baseUrl) => {
      await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({
          ...childBody(),
          assignments: [{ therapistId: "tm-2", role: "מובילה", startDate: "2026-09-01" }],
        }),
      });
      const childId = children[0].id;
      mocks.userId = "tm-3";

      const response = await request(
        baseUrl,
        `/school-clinic/children/${childId}/ieps/draft?organization_id=${organizationId}`,
        {
          method: "POST",
          body: JSON.stringify({
            profileId: "00000000-0000-4000-8000-000000000099",
            schoolYear: "2026–2027",
            period: "beginning",
            goalIds: [],
          }),
        },
      );

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "הרשומה לא נמצאה" });
    });
  });

  it("keeps the therapist boundary while allowing managers and admins to review every organization child", async () => {
    await withServer(async (baseUrl) => {
      await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({
          ...childBody("ילד של מטפלת שתיים"),
          assignments: [{ therapistId: "tm-2", role: "מובילה", startDate: "2026-09-01" }],
        }),
      });
      await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({
          ...childBody("ילד של מטפלת שלוש"),
          assignments: [{ therapistId: "tm-3", role: "מובילה", startDate: "2026-09-01" }],
        }),
      });
      const otherChildId = children[1].id;

      mocks.userId = "tm-2";
      const response = await request(
        baseUrl,
        `/school-clinic/workspace?organization_id=${organizationId}&child_id=${otherChildId}`,
        { method: "GET" },
      );
      const body = await response.json();

      expect(response.status).toBe(403);
      expect(body).toEqual({
        error: "אין לך הרשאה לצפות בתיק הילד/ה בארגון שנבחר.",
        code: "organization_child_access_denied",
      });

      mocks.userId = "tm-1";
      const managerResponse = await request(
        baseUrl,
        `/school-clinic/workspace?organization_id=${organizationId}&child_id=${otherChildId}`,
        { method: "GET" },
      );
      const managerBody = await managerResponse.json();
      expect(managerResponse.status).toBe(200);
      expect(managerBody.children).toHaveLength(1);
      expect(managerBody.children[0].id).toBe(otherChildId);

      mocks.userId = "tm-admin";
      const adminResponse = await request(
        baseUrl,
        `/school-clinic/workspace?organization_id=${organizationId}&child_id=${otherChildId}`,
        { method: "GET" },
      );
      const adminBody = await adminResponse.json();
      expect(adminResponse.status).toBe(200);
      expect(adminBody.children).toHaveLength(1);
      expect(adminBody.children[0].id).toBe(otherChildId);
    });
  });

  it("denies a therapist a valid child id from another organization", async () => {
    await withServer(async (baseUrl) => {
      const otherOrganizationChild = {
        id: "child-other-organization",
        organization_id: otherOrganizationId,
        name: "ילד מארגון אחר",
        age: 10,
        class_name: "ד׳1",
        status: "פעיל",
        updated_at: "2026-09-15T00:00:00.000Z",
      };
      children.push(otherOrganizationChild);
      assignments.push({
        id: "assignment-other-organization",
        organization_id: otherOrganizationId,
        child_id: otherOrganizationChild.id,
        therapist_id: "tm-3",
        role: "מובילה",
        status: "פעילה",
      });
      sessions.push({
        id: "session-other-organization",
        organization_id: otherOrganizationId,
        child_id: otherOrganizationChild.id,
        therapist_id: "tm-3",
        session_date: "2026-09-15",
        session_type: "קלינאות תקשורת",
        note: "מידע חסוי מארגון אחר",
      });

      mocks.userId = "tm-2";
      const response = await request(
        baseUrl,
        `/school-clinic/workspace?organization_id=${organizationId}&child_id=${otherOrganizationChild.id}`,
        { method: "GET" },
      );
      const body = await response.json();

      expect(response.status).toBe(403);
      expect(body).toEqual({
        error: "אין לך הרשאה לצפות בתיק הילד/ה בארגון שנבחר.",
        code: "organization_child_access_denied",
      });
    });
  });

  it("preserves personal and team-shared goal ownership", async () => {
    await withServer(async (baseUrl) => {
      await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = children[0].id;

      const response = await request(
        baseUrl,
        `/school-clinic/workspace?organization_id=${organizationId}&child_id=${childId}`,
        { method: "GET" },
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.children).toHaveLength(1);
      expect(body.children[0].id).toBe(childId);
      expect(body.children[0].assignments).toEqual(expect.arrayContaining([
        expect.objectContaining({
          therapistId: "tm-1",
          therapistName: "מטפלת אחת",
          role: "מובילה",
          isPrimary: true,
          organizationRole: "מנהל/ת ארגון",
        }),
        expect.objectContaining({
          therapistId: "tm-2",
          therapistName: "מטפלת שתיים",
          role: "מטפלת נוספת",
          isPrimary: false,
          organizationRole: "מטפל/ת",
        }),
      ]));
    });
  });

  it("preserves personal and team-shared goal ownership", async () => {
    await withServer(async (baseUrl) => {
      await request(baseUrl, "/school-clinic/children", {
        method: "POST",
        body: JSON.stringify({ ...childBody(), assignments: teamAssignments }),
      });
      const childId = children[0].id;

      const personalResponse = await request(baseUrl, `/school-clinic/children/${childId}/goals`, {
        method: "POST",
        body: JSON.stringify({
          title: "מטרה אישית",
          progress: 20,
          category: "שפה",
          ownerTherapistId: "tm-1",
          shared: false,
        }),
      });
      const sharedResponse = await request(baseUrl, `/school-clinic/children/${childId}/goals`, {
        method: "POST",
        body: JSON.stringify({
          title: "מטרה משותפת",
          progress: 10,
          category: "ויסות",
          ownerTherapistId: "tm-2",
          shared: true,
        }),
      });

      expect(personalResponse.status).toBe(201);
      expect(sharedResponse.status).toBe(201);
      expect(goals).toEqual(expect.arrayContaining([
        expect.objectContaining({ child_id: childId, owner_therapist_id: "tm-1", shared: false }),
        expect.objectContaining({ child_id: childId, owner_therapist_id: "tm-2", shared: true }),
      ]));
    });
  });
});

describe("legacy school/clinic browser-state migration", () => {
  it("converts a localStorage child with one therapistId into one lead assignment", () => {
    const snapshot = JSON.stringify({
      children: [{ id: "legacy-child", name: "ילד ישן", therapistId: "tm-legacy" }],
    });
    const migrated = migrateLegacyLocalStorageSnapshot(snapshot);
    const child = migrated?.children as Array<Record<string, any>>;

    expect(child[0].assignments).toEqual([
      {
        id: "legacy-legacy-child",
        therapistId: "tm-legacy",
        role: "מובילה",
        status: "פעילה",
        startDate: "לא ידוע",
      },
    ]);
    expect(migrateLegacyChildAssignments({
      id: "already-team-child",
      assignments: [{ id: "as-1", therapistId: "tm-1", role: "מובילה", status: "פעילה", startDate: "2026-09-01" }],
      therapistId: "tm-old",
    }).assignments).toHaveLength(1);
  });
});
