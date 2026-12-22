import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import healthRouter from "../src/routes/health";

describe("deep Supabase health check", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("checks Supabase connectivity without changing the shallow health response", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.example");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "test-anon-key");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);
    const app = express().use(healthRouter);

    expect((await request(app).get("/healthz")).body).toEqual({ status: "ok" });
    const response = await request(app).get("/healthz/deep");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok", checks: { supabase: "ok" } });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://supabase.example/rest/v1/",
      expect.objectContaining({
        method: "HEAD",
        headers: {
          apikey: "test-anon-key",
          Authorization: "Bearer test-anon-key",
        },
      }),
    );
  });

  it("returns only a generic unavailable state when Supabase cannot be reached", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.example");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "test-anon-key");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("sensitive provider details")));
    const response = await request(express().use(healthRouter)).get("/healthz/deep");
    expect(response.status).toBe(503);
    expect(JSON.stringify(response.body)).not.toContain("sensitive provider details");
    expect(response.body.checks).toEqual({ supabase: "error" });
  });
});
