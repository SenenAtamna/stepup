import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  loggerError: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("../src/lib/logger", () => ({
  logger: {
    error: mocks.loggerError,
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

import privateSharedPlansRouter from "../src/routes/private-shared-plans";

const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const childId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function query(table: string) {
  let selectedColumns = "";
  const builder = {
    select(columns = "") {
      selectedColumns = columns;
      return builder;
    },
    eq() {
      return builder;
    },
    order() {
      return builder;
    },
    async maybeSingle() {
      if (table === "children") {
        return { data: { id: childId, therapist_id: userId, organization_id: null, name: "synthetic" }, error: null };
      }
      return { data: null, error: null };
    },
    then(resolve: (value: { data: null; error: { code: string; message: string } | null }) => unknown) {
      const result = selectedColumns.includes("declined_at")
        ? { data: null, error: { code: "PGRST204", message: "synthetic private detail" } }
        : { data: null, error: null };
      return Promise.resolve(result).then(resolve);
    },
  };
  return builder;
}

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.invalid");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-test");
  mocks.loggerError.mockReset();
  mocks.createClient.mockImplementation((_url: string, key: string) => {
    if (key === "service-test") {
      return { from: (table: string) => query(table) };
    }
    return {
      auth: {
        getUser: async () => ({ data: { user: { id: userId } }, error: null }),
      },
    };
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("private plan access error logging", () => {
  it("logs only the database code and operation step before returning 503", async () => {
    const app = express();
    app.use(express.json());
    app.use(privateSharedPlansRouter);

    const response = await request(app)
      .get(`/private-plans/access?childId=${childId}`)
      .set("Authorization", "Bearer synthetic-test-token");

    expect(response.status).toBe(503);
    expect(mocks.loggerError).toHaveBeenCalledWith(
      { code: "PGRST204", operationStep: "load_private_plan_access" },
      "Private plan access lookup failed",
    );
    expect(JSON.stringify(mocks.loggerError.mock.calls)).not.toContain("synthetic private detail");
    expect(JSON.stringify(mocks.loggerError.mock.calls)).not.toContain(childId);
  });
});
