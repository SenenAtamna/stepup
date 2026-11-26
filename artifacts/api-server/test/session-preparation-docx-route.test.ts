import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  child: {
    id: "child-synthetic",
    name: "שם ילד סינתטי",
    age: 5,
    sensory_status: "תקין",
    motor_gross_status: "תקין",
    motor_fine_status: "נדרש תרגול",
    yearly_goals: [{
      id: "approved-goal-synthetic",
      description: "מטרה סינתטית: תרגול גזירה",
      category: "מוטוריקה עדינה",
      status: "in_progress",
    }],
  } as Record<string, any>,
  user: {
    id: "therapist-synthetic",
    email: "verified.therapist@example.test",
    email_confirmed_at: "2026-01-01T00:00:00.000Z",
  } as Record<string, any>,
  preparation: {
    id: "b2e4db93-f7e2-42fd-97bb-99ad1e04ac44",
    therapist_id: "therapist-synthetic",
    child_id: "child-synthetic",
    session_date: "2026-11-27",
    status: "ready",
    therapist_plan: { focus: "מיקוד סינתטי בגזירה", therapist_notes: "הערת בדיקה פרטית" },
    activities: [{ name: "גזירה והתאמת צורות" }],
    materials: ["מספריים בטיחותיים"],
    goal_links: [{
      id: "approved-goal-synthetic",
      description: "מטרה סינתטית: תרגול גזירה",
    }],
    worksheet: {},
    generation_metadata: {
      single_goal_focus: {
        origin: "approved_goal",
        id: "approved-goal-synthetic",
        description: "מטרה סינתטית: תרגול גזירה",
        domain: "מוטוריקה עדינה",
      },
      selected_scaffolding_level: "partial_support",
    },
  } as Record<string, any>,
  lastEmail: null as Record<string, any> | null,
  writes: 0,
  quotaCount: 0,
}));

const emailMocks = vi.hoisted(() => ({
  send: vi.fn(),
}));

function matchesContains(source: unknown, target: unknown): boolean {
  if (!target || typeof target !== "object" || Array.isArray(target)) return source === target;
  if (!source || typeof source !== "object" || Array.isArray(source)) return false;
  return Object.entries(target as Record<string, unknown>).every(([key, value]) =>
    key in (source as Record<string, unknown>) &&
    matchesContains((source as Record<string, unknown>)[key], value),
  );
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: fixtures.user }, error: null }),
    },
    from: (table: string) => {
      const query: any = {
        table,
        filters: [] as Array<{ field: string; value: unknown }>,
        containsValue: null as unknown,
        action: "select",
        updateValue: null as Record<string, unknown> | null,
      };
      query.select = () => query;
      query.eq = (field: string, value: unknown) => {
        query.filters.push({ field, value });
        return query;
      };
      query.order = () => query;
      query.limit = () => query;
      query.contains = (_field: string, value: unknown) => {
        query.containsValue = value;
        return query;
      };
      query.update = (value: Record<string, unknown>) => {
        query.action = "update";
        query.updateValue = value;
        fixtures.writes += 1;
        return query;
      };
      query.maybeSingle = async () => {
        const matches = (row: Record<string, any> | null) =>
          Boolean(row) &&
          query.filters.every(({ field, value }: { field: string; value: unknown }) => row![field] === value) &&
          (query.containsValue === null || matchesContains(row!.generation_metadata, query.containsValue));
        if (table === "children") return { data: matches(fixtures.child) ? fixtures.child : null, error: null };
        if (table === "profiles") return { data: { profession: "occupational_therapy" }, error: null };
        if (table === "session_preparations" && query.action === "update") {
          fixtures.preparation.generation_metadata = query.updateValue?.generation_metadata;
          return { data: { id: fixtures.preparation.id }, error: null };
        }
        if (table === "session_preparations") {
          return { data: matches(fixtures.preparation) ? fixtures.preparation : null, error: null };
        }
        return { data: null, error: null };
      };
      query.then = (resolve: (value: any) => unknown, reject: (error: unknown) => unknown) =>
        Promise.resolve()
          .then(() => resolve({ data: table === "ai_reports" ? [] : null, error: null }))
          .catch(reject);
      return query;
    },
  }),
}));

vi.mock("../src/lib/subscription", () => ({
  checkSubscriptionAccess: async () => ({ allowed: true }),
}));

vi.mock("../src/lib/worksheet-usage-quota", () => ({
  WORKSHEET_DAILY_LIMIT: 5,
  WorksheetQuotaExceededError: class extends Error {},
  worksheetQuota: {
    reserve: async () => {
      fixtures.quotaCount += 1;
      return { id: `reservation-${fixtures.quotaCount}`, used: fixtures.quotaCount, remaining: 5 - fixtures.quotaCount };
    },
    release: async () => {
      fixtures.quotaCount = Math.max(0, fixtures.quotaCount - 1);
    },
  },
}));

vi.mock("../src/lib/email-delivery", () => ({
  isEmailDeliveryDisabled: () => false,
  sendEmailViaProvider: emailMocks.send,
}));

import sessionPreparationDocxRouter from "../src/routes/session-preparation-docx";

describe("session preparation DOCX delivery routes", () => {
  let server: Server | null = null;
  let baseUrl = "";
  let previousUrl: string | undefined;
  let previousAnonKey: string | undefined;
  let previousMailFrom: string | undefined;
  let previousAppUrl: string | undefined;

  beforeEach(async () => {
    fixtures.writes = 0;
    fixtures.quotaCount = 0;
    fixtures.lastEmail = null;
    fixtures.child.name = "שם ילד סינתטי";
    fixtures.child.yearly_goals = [{
      id: "approved-goal-synthetic",
      description: "מטרה סינתטית: תרגול גזירה",
      category: "מוטוריקה עדינה",
      status: "in_progress",
    }];
    fixtures.preparation.activities = [{ name: "גזירה והתאמת צורות" }];
    fixtures.preparation.goal_links = [{
      id: "approved-goal-synthetic",
      description: "מטרה סינתטית: תרגול גזירה",
    }];
    fixtures.preparation.therapist_plan = {
      focus: "מיקוד סינתטי בגזירה",
      therapist_notes: "הערת בדיקה פרטית",
    };
    fixtures.user.email = "verified.therapist@example.test";
    fixtures.user.email_confirmed_at = "2026-01-01T00:00:00.000Z";
    fixtures.preparation.generation_metadata = {
      single_goal_focus: {
        origin: "approved_goal",
        id: "approved-goal-synthetic",
        description: "מטרה סינתטית: תרגול גזירה",
        domain: "מוטוריקה עדינה",
      },
      selected_scaffolding_level: "partial_support",
    };
    emailMocks.send.mockReset().mockImplementation(async (request: Record<string, any>) => {
      fixtures.lastEmail = request.body;
      return { ok: true, status: 202 };
    });
    previousUrl = process.env.VITE_SUPABASE_URL;
    previousAnonKey = process.env.VITE_SUPABASE_ANON_KEY;
    previousMailFrom = process.env.MAIL_FROM;
    previousAppUrl = process.env.APP_PUBLIC_URL;
    process.env.VITE_SUPABASE_URL = "https://synthetic.supabase.co";
    process.env.VITE_SUPABASE_ANON_KEY = "synthetic-anon-key";
    process.env.MAIL_FROM = "STEPUP <no-reply@example.test>";
    process.env.APP_PUBLIC_URL = "https://stepup.example.test";

    const app = express();
    app.use(express.json());
    app.use(sessionPreparationDocxRouter);
    server = await new Promise((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = null;
    if (previousUrl === undefined) delete process.env.VITE_SUPABASE_URL;
    else process.env.VITE_SUPABASE_URL = previousUrl;
    if (previousAnonKey === undefined) delete process.env.VITE_SUPABASE_ANON_KEY;
    else process.env.VITE_SUPABASE_ANON_KEY = previousAnonKey;
    if (previousMailFrom === undefined) delete process.env.MAIL_FROM;
    else process.env.MAIL_FROM = previousMailFrom;
    if (previousAppUrl === undefined) delete process.env.APP_PUBLIC_URL;
    else process.env.APP_PUBLIC_URL = previousAppUrl;
  });

  it("downloads an A4 RTL document without exporting a child name or therapist notes", async () => {
    const response = await fetch(`${baseUrl}/session-preparations/${fixtures.preparation.id}/docx`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-test-token" },
    });
    const buffer = Buffer.from(await response.arrayBuffer());
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("officedocument.wordprocessingml");
    const archive = await (await import("jszip")).default.loadAsync(buffer);
    const xml = await archive.file("word/document.xml")!.async("string");
    expect(xml).toContain("הכנה ממוקדת למפגש הבא");
    expect(xml).toContain("מטרה סינתטית");
    expect(xml).toContain("גזירה מדורגת בחומרים עמידים");
    expect(xml).not.toContain("גזירה והתאמת צורות");
    expect(xml).toContain("w:w=\"11905\"");
    expect(xml).toContain("<w:bidi w:val=\"1\"/>");
    expect(Object.keys(archive.files).some((path) => path.startsWith("word/media/"))).toBe(true);
    expect(xml).not.toContain("שם ילד סינתטי");
    expect(xml).not.toContain("הערת בדיקה פרטית");
  });

  it("does not substitute a mismatched activity for a balance goal when no OT worksheet exists", async () => {
    fixtures.child.yearly_goals = [{
      id: "balance-goal-synthetic",
      description: "שיפור שיווי משקל ותנועה במרחב",
      category: "מוטוריקה גסה",
      status: "in_progress",
    }];
    fixtures.preparation.goal_links = [{
      id: "balance-goal-synthetic",
      description: "שיפור שיווי משקל ותנועה במרחב",
    }];
    fixtures.preparation.activities = [{ name: "מתאימים צורות" }];
    fixtures.preparation.generation_metadata = {
      single_goal_focus: {
        origin: "approved_goal",
        id: "balance-goal-synthetic",
        description: "שיפור שיווי משקל ותנועה במרחב",
        domain: "מוטוריקה גסה",
      },
      selected_scaffolding_level: "partial_support",
    };

    const response = await fetch(`${baseUrl}/session-preparations/${fixtures.preparation.id}/docx`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-test-token" },
    });
    const buffer = Buffer.from(await response.arrayBuffer());
    expect(response.status).toBe(200);
    const archive = await (await import("jszip")).default.loadAsync(buffer);
    const xml = await archive.file("word/document.xml")!.async("string");
    expect(xml).toContain("שיפור שיווי משקל ותנועה במרחב");
    expect(xml).toContain("הקובץ כולל הנחיות בלבד");
    expect(xml).not.toContain("מתאימים צורות");
    expect(archive.file("word/media/")).toBeNull();
  });

  it("sends a generic one-time secure link only to the authenticated verified email", async () => {
    const response = await fetch(`${baseUrl}/session-preparations/${fixtures.preparation.id}/docx/email`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ to: "other.person@example.test" }),
    });
    expect(response.status).toBe(200);
    expect(emailMocks.send).toHaveBeenCalledOnce();
    const request = emailMocks.send.mock.calls[0][0];
    expect(request.body.to).toEqual(["verified.therapist@example.test"]);
    expect(request.body.attachments).toBeUndefined();
    expect(request.body.subject).not.toContain("שם ילד");
    expect(request.body.text).not.toContain("מטרה סינתטית");
    expect(request.body.html).not.toContain("שם ילד סינתטי");
    expect(fixtures.preparation.generation_metadata.session_preparation_docx_delivery.token_hash).toBeTruthy();
    expect(fixtures.preparation.generation_metadata.session_preparation_docx_delivery.token_hash)
      .not.toContain("token=");

    const url = request.body.text.match(/https:\/\/\S+/)?.[0];
    const token = url && new URL(url).searchParams.get("token");
    expect(token).toBeTruthy();
    const redeemed = await fetch(`${baseUrl}/session-preparation-docx/redeem`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token }),
    });
    expect(redeemed.status).toBe(200);
    const secondAttempt = await fetch(`${baseUrl}/session-preparation-docx/redeem`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token }),
    });
    expect(secondAttempt.status).toBe(410);
  });
});
