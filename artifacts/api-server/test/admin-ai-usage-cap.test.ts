import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  upsert: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));

import router from "../src/routes/admin-ai-usage";

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const TARGET_ID = "22222222-2222-4222-8222-222222222222";

async function request(input: {
  isAdmin?: boolean;
  dailyTokenCap?: unknown;
  monthlyTokenCap?: unknown;
  omitDaily?: boolean;
  missingOverrideTable?: boolean;
}) {
  process.env.VITE_SUPABASE_URL = "https://supabase.test";
  process.env.VITE_SUPABASE_ANON_KEY = "anon";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
  const caller = {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { id: ADMIN_ID } },
        error: null,
      })),
    },
  };
  const profileQuery = {
    eq: vi.fn((_column: string, value: string) => ({
      maybeSingle: vi.fn(async () => ({
        data: value === ADMIN_ID
          ? { id: ADMIN_ID, is_admin: input.isAdmin ?? true }
          : { id: TARGET_ID },
        error: null,
      })),
    })),
  };
  const admin = {
    from: vi.fn((table: string) => {
      if (table === "profiles") {
        return { select: vi.fn(() => profileQuery) };
      }
      if (table === "ai_usage_cap_overrides") {
        return {
          upsert: mocks.upsert,
          delete: vi.fn(() => ({
            eq: mocks.delete,
          })),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  };
  mocks.createClient.mockImplementation((_url: string, key: string) =>
    key === "anon" ? caller : admin,
  );
  mocks.upsert.mockResolvedValue({
    error: input.missingOverrideTable ? { code: "PGRST205" } : null,
  });
  mocks.delete.mockResolvedValue({ error: null });

  const body: Record<string, unknown> = {
    therapistId: TARGET_ID,
    monthlyTokenCap: input.monthlyTokenCap ?? null,
  };
  if (!input.omitDaily) body.dailyTokenCap = input.dailyTokenCap ?? null;
  const app = express();
  app.use(express.json());
  app.use(router);
  const server = app.listen(0);
  try {
    const { port } = server.address() as { port: number };
    return await fetch(`http://127.0.0.1:${port}/admin/ai-usage/cap`, {
      method: "POST",
      headers: { Authorization: "Bearer test", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function requestSummary() {
  process.env.VITE_SUPABASE_URL = "https://supabase.test";
  process.env.VITE_SUPABASE_ANON_KEY = "anon";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
  process.env.AI_DAILY_TOKEN_CAP = "100";
  process.env.AI_MONTHLY_TOKEN_CAP = "1000";
  const event = {
    id: "event-1",
    therapist_id: TARGET_ID,
    child_id: null,
    job_id: null,
    task_type: "annual_work_plan",
    model: "gpt-5",
    attempt: 1,
    input_tokens: 80,
    output_tokens: 0,
    total_tokens: 80,
    estimated_cost_usd: null,
    created_at: new Date(Date.now() - 1_000).toISOString(),
  };
  const caller = {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { id: ADMIN_ID } },
        error: null,
      })),
    },
  };
  const admin = {
    from: vi.fn((table: string) => {
      if (table === "profiles") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn((_column: string, value: string) => ({
              maybeSingle: vi.fn(async () => ({
                data: { id: value, is_admin: value === ADMIN_ID },
                error: null,
              })),
            })),
            in: vi.fn(async () => ({
              data: [{
                id: TARGET_ID,
                full_name: "משתמש/ת בדיקה",
                email: null,
                is_admin: false,
              }],
              error: null,
            })),
          })),
        };
      }
      if (table === "ai_usage_events") {
        return {
          select: vi.fn(() => ({
            order: vi.fn(() => ({
              range: vi.fn(async () => ({ data: [event], error: null })),
              limit: vi.fn(async () => ({ data: [event], error: null })),
            })),
          })),
        };
      }
      if (table === "ai_usage_cap_overrides") {
        return {
          select: vi.fn(() => ({
            in: vi.fn(async () => ({ data: [], error: null })),
          })),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  };
  mocks.createClient.mockImplementation((_url: string, key: string) =>
    key === "anon" ? caller : admin,
  );
  const app = express();
  app.use(express.json());
  app.use(router);
  const server = app.listen(0);
  try {
    const { port } = server.address() as { port: number };
    return await fetch(`http://127.0.0.1:${port}/admin/ai-usage`, {
      method: "POST",
      headers: { Authorization: "Bearer test", "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

beforeEach(() => {
  mocks.createClient.mockReset();
  mocks.upsert.mockReset();
  mocks.delete.mockReset();
});

afterEach(() => vi.restoreAllMocks());

describe("admin AI usage cap endpoint", () => {
  it("allows only an authenticated administrator to change a user's caps", async () => {
    const response = await request({ isAdmin: false, dailyTokenCap: 500 });
    expect(response.status).toBe(403);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("saves a validated daily and monthly personal override", async () => {
    const response = await request({ dailyTokenCap: 500, monthlyTokenCap: 4_000 });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        therapist_id: TARGET_ID,
        daily_token_cap: 500,
        monthly_token_cap: 4_000,
        updated_by: ADMIN_ID,
      }),
      { onConflict: "therapist_id" },
    );
  });

  it("rejects invalid or incomplete limits before writing", async () => {
    const invalid = await request({ dailyTokenCap: -1, monthlyTokenCap: 4_000 });
    expect(invalid.status).toBe(400);
    expect(mocks.upsert).not.toHaveBeenCalled();
    const incomplete = await request({ monthlyTokenCap: 4_000, omitDaily: true });
    expect(incomplete.status).toBe(400);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("returns a safe setup response when the forward-only table is not installed", async () => {
    const response = await request({
      dailyTokenCap: 500,
      monthlyTokenCap: 4_000,
      missingOverrideTable: true,
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      code: "ai_usage_cap_schema_unavailable",
      error: expect.stringContaining("המכסות הכלליות"),
    });
  });

  it("marks a user at the 80-percent threshold as near the limit", async () => {
    const response = await requestSummary();
    expect(response.status).toBe(200);
    const body = await response.json() as {
      summary: { byTherapist: Array<{ capStatus: { daily: { nearLimit: boolean; utilizationPercent: number } } }> };
    };
    expect(body.summary.byTherapist[0]?.capStatus.daily).toMatchObject({
      nearLimit: true,
      utilizationPercent: 80,
    });
  });
});
