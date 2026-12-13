import express from "express";
import { MemoryStore } from "express-rate-limit";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import {
  allowedOriginsFromEnvironment,
  browserSmokeRateLimitOverrides,
  createApiRateLimiters,
  installHttpSecurity,
  trustProxyHopsFromEnvironment,
} from "../src/lib/http-security";

function createTestApp(options: {
  env?: Record<string, string | undefined>;
  limits?: Parameters<typeof createApiRateLimiters>[0];
} = {}) {
  const app = express();
  installHttpSecurity(
    app,
    options.env ?? {
      NODE_ENV: "test",
      ALLOWED_ORIGINS: "https://stepup.test/",
    },
    options.limits,
  );
  app.use(express.json());
  app.get("/api/resource", (_req, res) => res.json({ ok: true }));
  app.post("/api/join-request", (_req, res) => res.json({ ok: true }));
  app.post("/api/create-user", (_req, res) => res.json({ ok: true }));
  app.post("/api/admin/reset-password", (_req, res) => res.json({ ok: true }));
  app.post("/api/auth/verify-signup", (_req, res) => res.json({ ok: true }));
  app.post("/api/visual-worksheets/email", (_req, res) => res.json({ ok: true }));
  app.get("/api/healthz/db", (_req, res) => res.json({ ok: true }));
  app.post("/api/webhooks/provider", (_req, res) => res.json({ ok: true }));
  return app;
}

describe("HTTP security middleware", () => {
  it("normalizes configured origins and uses local-only development defaults", () => {
    expect(allowedOriginsFromEnvironment({
      NODE_ENV: "production",
      ALLOWED_ORIGINS: " https://stepup.test/ ,https://stepup.example ",
    })).toEqual(["https://stepup.test", "https://stepup.example"]);

    expect(allowedOriginsFromEnvironment({
      NODE_ENV: "development",
      REPLIT_DEV_DOMAIN: "preview.example.replit.dev",
    })).toEqual(expect.arrayContaining([
      "http://localhost:5173",
      "http://127.0.0.1:5000",
      "https://preview.example.replit.dev",
    ]));
    expect(allowedOriginsFromEnvironment({ NODE_ENV: "production" })).toEqual([]);
    expect(() => allowedOriginsFromEnvironment({
      NODE_ENV: "production",
      ALLOWED_ORIGINS: "*",
    })).toThrow(/ALLOWED_ORIGINS/);
  });

  it("sets a bounded proxy hop count instead of trusting arbitrary forwarded headers", () => {
    expect(trustProxyHopsFromEnvironment({})).toBe(1);
    expect(trustProxyHopsFromEnvironment({ TRUST_PROXY_HOPS: "0" })).toBe(0);
    expect(trustProxyHopsFromEnvironment({ TRUST_PROXY_HOPS: "2" })).toBe(2);
    expect(() => trustProxyHopsFromEnvironment({ TRUST_PROXY_HOPS: "true" })).toThrow();
    expect(() => trustProxyHopsFromEnvironment({ TRUST_PROXY_HOPS: "3" })).toThrow();
  });

  it("creates an independent pluggable rate-limit store for each limiter", () => {
    const storeFactory = vi.fn(() => new MemoryStore());
    createApiRateLimiters({}, storeFactory);
    expect(storeFactory).toHaveBeenCalledTimes(3);
  });

  it("raises only the development browser-smoke general limit", () => {
    expect(browserSmokeRateLimitOverrides({
      NODE_ENV: "development",
      STEPUP_ORGANIZATION_BROWSER_SMOKE: "1",
    })).toEqual({
      general: { windowMs: 15 * 60_000, max: 2_000 },
    });
    expect(browserSmokeRateLimitOverrides({
      NODE_ENV: "production",
      STEPUP_ORGANIZATION_BROWSER_SMOKE: "1",
    })).toEqual({});
    expect(browserSmokeRateLimitOverrides({
      NODE_ENV: "development",
    })).toEqual({});
  });

  it("allows configured browser origins and rejects unlisted origins", async () => {
    const app = createTestApp();
    const allowed = await request(app)
      .get("/api/resource")
      .set("Origin", "https://stepup.test");
    expect(allowed.status).toBe(200);
    expect(allowed.headers["access-control-allow-origin"]).toBe("https://stepup.test");

    const rejected = await request(app)
      .get("/api/resource")
      .set("Origin", "https://attacker.test");
    expect(rejected.status).toBe(403);
    expect(rejected.body.error).toBe("מקור הבקשה אינו מורשה.");
    expect(rejected.headers["access-control-allow-origin"]).toBeUndefined();

    const preflight = await request(app)
      .options("/api/resource")
      .set("Origin", "https://stepup.test")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "authorization,content-type");
    expect(preflight.status).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe("https://stepup.test");
  });

  it("continues to serve requests without Origin and does not block health or webhooks", async () => {
    const nativeClientApp = createTestApp();
    expect((await request(nativeClientApp).post("/api/join-request")).status).toBe(200);

    const app = createTestApp({
      limits: {
        general: { windowMs: 60_000, max: 1 },
        authentication: { windowMs: 60_000, max: 1 },
        delivery: { windowMs: 60_000, max: 1 },
      },
    });

    expect((await request(app).get("/api/resource")).status).toBe(200);
    expect((await request(app).get("/api/resource")).status).toBe(429);
    expect((await request(app).get("/api/healthz/db").set("Origin", "https://attacker.test")).status).toBe(200);
    expect((await request(app).post("/api/webhooks/provider").set("Origin", "https://attacker.test")).status).toBe(200);
  });

  it("returns Hebrew 429 responses and Retry-After for general and sensitive limits", async () => {
    const generalApp = createTestApp({
      limits: {
        general: { windowMs: 60_000, max: 1 },
        authentication: { windowMs: 60_000, max: 100 },
        delivery: { windowMs: 60_000, max: 100 },
      },
    });
    await request(generalApp).get("/api/resource");
    const generalExceeded = await request(generalApp).get("/api/resource");
    expect(generalExceeded.status).toBe(429);
    expect(generalExceeded.headers["retry-after"]).toBe("60");
    expect(generalExceeded.body.error).toMatch(/בקשות/);

    const sensitiveApp = createTestApp({
      limits: {
        general: { windowMs: 60_000, max: 100 },
        authentication: { windowMs: 60_000, max: 1 },
        delivery: { windowMs: 60_000, max: 100 },
      },
    });
    await request(sensitiveApp).post("/api/join-request");
    const sensitiveExceeded = await request(sensitiveApp).post("/api/auth/verify-signup");
    expect(sensitiveExceeded.status).toBe(429);
    expect(sensitiveExceeded.headers["retry-after"]).toBe("60");
    expect(sensitiveExceeded.body.error).toMatch(/בקשות/);

    const resetApp = createTestApp({
      limits: {
        general: { windowMs: 60_000, max: 100 },
        authentication: { windowMs: 60_000, max: 1 },
        delivery: { windowMs: 60_000, max: 100 },
      },
    });
    await request(resetApp).post("/api/create-user");
    const resetExceeded = await request(resetApp).post("/api/admin/reset-password");
    expect(resetExceeded.status).toBe(429);
    expect(resetExceeded.headers["retry-after"]).toBe("60");

    const deliveryApp = createTestApp({
      limits: {
        general: { windowMs: 60_000, max: 100 },
        authentication: { windowMs: 60_000, max: 100 },
        delivery: { windowMs: 60_000, max: 1 },
      },
    });
    await request(deliveryApp).post("/api/visual-worksheets/email");
    const deliveryExceeded = await request(deliveryApp).post("/api/visual-worksheets/email");
    expect(deliveryExceeded.status).toBe(429);
    expect(deliveryExceeded.headers["retry-after"]).toBe("60");
    expect(deliveryExceeded.body.error).toMatch(/בקשות/);
  });

  it("adds the expected security headers without restricting cross-origin downloads", async () => {
    const response = await request(createTestApp()).get("/api/resource");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("DENY");
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
    expect(response.headers["cross-origin-resource-policy"]).toBe("cross-origin");
    expect(response.headers["content-security-policy"]).toContain("default-src 'none'");
  });
});
