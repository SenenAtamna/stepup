import express from "express";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import schoolClinicRouter from "../src/routes/school-clinic";

const orgA = "org-a";
const orgB = "org-b";
const childA = "child-a";
const childB = "child-b";

const profiles = [
  { id: "therapist-a", full_name: "מטפלת א", email: "a@test", profession: "ריפוי בעיסוק", organization_id: orgB, organization_role: "therapist", is_admin: false },
  { id: "therapist-b", full_name: "מטפלת ב", email: "b@test", profession: "קלינאות תקשורת", organization_id: orgB, organization_role: "therapist", is_admin: false },
  { id: "therapist-c", full_name: "מטפלת ג", email: "c@test", profession: "פיזיותרפיה", organization_id: orgA, organization_role: "therapist", is_admin: false },
  { id: "consultant", full_name: "יועצת", email: "d@test", profession: "פסיכולוגיה", organization_id: orgA, organization_role: "therapist", is_admin: false },
  { id: "manager", full_name: "מנהלת", email: "manager@test", profession: null, organization_id: orgA, organization_role: "manager", is_admin: false },
  { id: "admin", full_name: "מנהל מערכת", email: "admin@test", profession: null, organization_id: orgA, organization_role: null, is_admin: true },
];

const memberships = [
  { user_id: "therapist-a", organization_id: orgA, organization_role: "therapist", status: "approved" },
  { user_id: "therapist-b", organization_id: orgA, organization_role: "therapist", status: "approved" },
  { user_id: "therapist-c", organization_id: orgA, organization_role: "therapist", status: "approved" },
  { user_id: "consultant", organization_id: orgA, organization_role: "therapist", status: "approved" },
  { user_id: "manager", organization_id: orgA, organization_role: "manager", status: "approved" },
];

const organizations = [
  { id: orgA, name: "ארגון א", type: "clinic", join_code: "ORGA1111" },
  { id: orgB, name: "ארגון ב", type: "school", join_code: "ORGB2222" },
];

const children = [
  { id: childA, organization_id: orgA, name: "ילד בארגון א", age: 8, class_name: "א", status: "פעיל", updated_at: "2026-10-01" },
  { id: childB, organization_id: orgB, name: "ילד בארגון ב", age: 7, class_name: "ב", status: "פעיל", updated_at: "2026-10-01" },
];

const assignments = [
  { id: "assignment-a", organization_id: orgA, child_id: childA, therapist_id: "therapist-a", role: "מטפלת נוספת", status: "פעילה" },
  { id: "assignment-b", organization_id: orgA, child_id: childA, therapist_id: "therapist-b", role: "מטפלת נוספת", status: "פעילה" },
  { id: "assignment-consultant", organization_id: orgA, child_id: childA, therapist_id: "consultant", role: "יועצת", status: "פעילה" },
];

const notes = [
  { id: "note-a", organization_id: orgA, child_id: childA, author_id: "therapist-a", body: "הערה של מטפלת א", created_at: "2026-10-02" },
  { id: "note-b", organization_id: orgA, child_id: childA, author_id: "therapist-b", body: "הערה של מטפלת ב", created_at: "2026-10-03" },
];

const sessions = [
  { id: "session-a", organization_id: orgA, child_id: childA, therapist_id: "therapist-a", note: "מפגש פרטי למטפלת א" },
  { id: "session-b", organization_id: orgA, child_id: childA, therapist_id: "therapist-b", note: "מפגש פרטי למטפלת ב" },
  { id: "session-other-org", organization_id: orgB, child_id: childB, therapist_id: "therapist-a", note: "מפגש בארגון אחר" },
];

const tables: Record<string, Array<Record<string, unknown>>> = {
  profiles,
  organization_memberships: memberships,
  organizations,
  school_clinic_children: children,
  school_clinic_child_assignments: assignments,
  school_clinic_notes: notes,
  school_clinic_sessions: sessions,
};

function rowsFor(table: string, filters: Map<string, unknown>, included?: { column: string; values: unknown[] }) {
  return (tables[table] || []).filter((row) => {
    for (const [column, value] of filters) {
      if (row[column] !== value) return false;
    }
    if (included && !included.values.includes(row[included.column])) return false;
    return true;
  });
}

function adminClient() {
  return {
    from(table: string) {
      const filters = new Map<string, unknown>();
      let included: { column: string; values: unknown[] } | undefined;
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          filters.set(column, value);
          return builder;
        },
        in: (column: string, values: unknown[]) => {
          included = { column, values };
          return builder;
        },
        order: () => builder,
        limit: () => builder,
        update: () => builder,
        upsert: () => builder,
        insert: () => builder,
        maybeSingle: async () => ({ data: rowsFor(table, filters, included)[0] ?? null, error: null }),
        single: async () => ({ data: rowsFor(table, filters, included)[0] ?? null, error: null }),
        then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
          Promise.resolve({ data: rowsFor(table, filters, included), error: null }).then(resolve, reject),
      };
      return builder;
    },
  };
}

async function request(userId: string, path: string, init: RequestInit = {}) {
  process.env.VITE_SUPABASE_URL = "https://supabase.test";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
  mocks.createClient.mockImplementation((_url: string, key: string) => {
    if (key === "anon-key") {
      return {
        auth: {
          getUser: async () => ({ data: { user: { id: userId, email: `${userId}@test` } }, error: null }),
        },
      };
    }
    return adminClient();
  });
  const app = express();
  app.use(express.json());
  app.use(schoolClinicRouter);
  const server = app.listen(0);
  try {
    const address = server.address() as { port: number };
    return await fetch(`http://127.0.0.1:${address.port}${path}`, {
      ...init,
      headers: {
        Authorization: "Bearer test-token",
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("clinic and private workspace isolation", () => {
  it("does not open an organization from the profile pointer when the request has no organization", async () => {
    const response = await request("therapist-a", "/school-clinic/workspace");
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.code).toBe("organization_selection_required");
    expect(body.organizations.map((organization: { id: string }) => organization.id)).toEqual([orgA]);
    expect(body.children).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("ילד בארגון");
  });

  it("returns only the requested organization's assigned children and the therapist's own notes and sessions", async () => {
    const response = await request("therapist-b", `/school-clinic/workspace?organization_id=${orgA}&child_id=${childA}`);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.organization.id).toBe(orgA);
    expect(body.children.map((child: { name: string }) => child.name)).toEqual(["ילד בארגון א"]);
    expect(body.notes.map((note: { body: string; authorId: string }) => note.body)).toEqual(["הערה של מטפלת ב"]);
    expect(body.sessions.map((session: { note: string }) => session.note)).toEqual(["מפגש פרטי למטפלת ב"]);
    expect(JSON.stringify(body)).not.toContain("ילד בארגון ב");
    expect(JSON.stringify(body)).not.toContain("הערה של מטפלת א");
    expect(JSON.stringify(body)).not.toContain("מפגש פרטי למטפלת א");
    expect(JSON.stringify(body)).not.toContain("מפגש בארגון אחר");
  });

  it("preserves full organization-note and session oversight for managers", async () => {
    const response = await request("manager", `/school-clinic/workspace?organization_id=${orgA}&child_id=${childA}`);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.currentUserRole).toBe("manager");
    expect(body.notes.map((note: { body: string }) => note.body).sort()).toEqual([
      "הערה של מטפלת א",
      "הערה של מטפלת ב",
    ]);
    expect(body.sessions.map((session: { note: string }) => session.note).sort()).toEqual([
      "מפגש פרטי למטפלת א",
      "מפגש פרטי למטפלת ב",
    ]);
  });

  it("returns no records for another organization or an unassigned therapist", async () => {
    const otherOrganization = await request("therapist-a", `/school-clinic/workspace?organization_id=${orgB}`);
    expect(otherOrganization.status).toBe(403);

    const unassigned = await request("therapist-c", `/school-clinic/workspace?organization_id=${orgA}`);
    const unassignedBody = await unassigned.json();
    expect(unassigned.status).toBe(200);
    expect(unassignedBody.children).toEqual([]);
    expect(unassignedBody.notes).toEqual([]);

    const unassignedChild = await request("therapist-c", `/school-clinic/workspace?organization_id=${orgA}&child_id=${childA}`);
    expect(unassignedChild.status).toBe(403);
  });

  it("refuses a write from a consultant assignment", async () => {
    const response = await request("consultant", `/school-clinic/children/${childA}/goals?organization_id=${orgA}`, {
      method: "POST",
      body: JSON.stringify({ title: "מטרה חדשה", progress: 10 }),
    });
    expect(response.status).toBe(403);
  });

  it("asks a system admin to choose when no organization is in the request", async () => {
    const response = await request("admin", "/school-clinic/workspace");
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.code).toBe("organization_selection_required");
    expect(body.children).toBeUndefined();
  });
});
