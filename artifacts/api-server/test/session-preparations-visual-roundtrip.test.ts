import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => {
  const child = {
    yearly_goals: [{ id: "approved-goal-1", description: "שיפור התאמה" }],
  };
  const preparation: Record<string, any> = {
    id: "preparation-1",
    therapist_id: "therapist-1",
    child_id: "child-1",
    session_date: "2026-11-20",
    status: "ready",
    therapist_plan: { therapist_notes: "הערות פרטיות" },
    worksheet: { title: "דף ישן", therapist_notes: "הערות פרטיות" },
  };
  return { child, preparation };
});

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "therapist-1" } } }) },
    from: (table: string) => {
      const query: any = { filters: {}, patch: null };
      query.select = () => query;
      query.update = (patch: Record<string, unknown>) => {
        query.patch = patch;
        return query;
      };
      query.eq = (field: string, value: unknown) => {
        query.filters[field] = value;
        return query;
      };
      query.maybeSingle = async () => {
        if (table === "children") return { data: fixtures.child, error: null };
        if (query.patch) Object.assign(fixtures.preparation, query.patch);
        return { data: fixtures.preparation, error: null };
      };
      return query;
    },
  }),
}));

vi.mock("../src/lib/subscription", () => ({
  checkSubscriptionAccess: async () => ({ allowed: true }),
}));

import sessionPreparationsRouter from "../src/routes/session-preparations";

describe("visual session worksheet persistence", () => {
  let server: Server | null = null;
  let baseUrl = "";

  beforeEach(async () => {
    fixtures.preparation.worksheet = { title: "דף ישן", therapist_notes: "הערות פרטיות" };
    const app = express();
    app.use(express.json());
    app.use(sessionPreparationsRouter);
    server = await new Promise((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    const address = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = null;
  });

  it("saves, reloads, and returns only child-safe structured worksheet data", async () => {
    const patch = await fetch(`${baseUrl}/session-preparations/preparation-1`, {
      method: "PATCH",
      headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        worksheet: {
          title: "מתאימים צורות",
          child_message: "בואו ננסה",
          instructions: "מתחו קו בין הצורות.",
          prompts: ["מצאו זוג"],
          therapist_notes: "לעולם לא להציג לילד",
          visual: {
            templateId: "matching-shapes",
            activityType: "matching",
            skill: "התאמה חזותית",
            difficulty: "challenge",
            ageRange: "6–10",
            approvedGoalId: "approved-goal-1",
          },
        },
      }),
    });
    expect(patch.status).toBe(200);

    const reloaded = await fetch(`${baseUrl}/session-preparations/preparation-1/worksheet`, {
      headers: { Authorization: "Bearer test-token" },
    });
    expect(reloaded.status).toBe(200);
    const { preparation } = await reloaded.json();
    expect(preparation.worksheet).toMatchObject({
      title: "מתאימים צורות",
      instructions: "מתחו קו בין הצורות.",
      prompts: ["מצאו זוג"],
      visual: {
        templateId: "matching-shapes",
        activityType: "matching",
        skill: "התאמה חזותית",
        difficulty: "challenge",
        ageRange: "6–10",
      },
    });
    expect(preparation.worksheet).not.toHaveProperty("therapist_notes");
    expect(preparation.worksheet.visual).not.toHaveProperty("approvedGoalId");
  });
});
