import express from "express";
import request from "supertest";
import cors from "cors";
import { describe, expect, it } from "vitest";
import {
  buildCorsOptions,
  isCorsAllowlistConfigured,
  resolveTrustProxy,
  securityHeaders,
} from "../src/lib/http-security";
import { createRateLimiter } from "../src/lib/rate-limit";
import { apiRateLimiters, isPublicWritePath } from "../src/lib/api-rate-limits";

function appWith(env: NodeJS.ProcessEnv) {
  const app = express();
  app.use(securityHeaders);
  app.use(cors(buildCorsOptions(env)));
  app.get("/ping", (_req, res) => res.json({ ok: true }));
  return app;
}

describe("CORS allowlist", () => {
  it("stays permissive when ALLOWED_ORIGINS is not configured", async () => {
    const response = await request(appWith({}))
      .get("/ping")
      .set("Origin", "https://anything.example");
    expect(response.headers["access-control-allow-origin"]).toBe("*");
    expect(isCorsAllowlistConfigured({})).toBe(false);
  });

  it("only echoes configured origins and tolerates trailing slashes", async () => {
    const env = { ALLOWED_ORIGINS: "https://stepupapp.co/, https://clinic.stepupapp.co" };
    const app = appWith(env);

    const allowed = await request(app).get("/ping").set("Origin", "https://stepupapp.co");
    expect(allowed.headers["access-control-allow-origin"]).toBe("https://stepupapp.co");

    const blocked = await request(app).get("/ping").set("Origin", "https://evil.example");
    expect(blocked.headers["access-control-allow-origin"]).toBeUndefined();
    expect(isCorsAllowlistConfigured(env)).toBe(true);
  });

  it("does not block requests that carry no Origin header", async () => {
    const app = appWith({ ALLOWED_ORIGINS: "https://stepupapp.co" });
    await request(app).get("/ping").expect(200);
  });
});

describe("security headers", () => {
  it("sets defensive headers and no X-Powered-By", async () => {
    const response = await request(appWith({})).get("/ping");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("DENY");
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
    expect(response.headers["x-powered-by"]).toBeUndefined();
  });
});

describe("trust proxy resolution", () => {
  it("defaults to one hop in production only", () => {
    expect(resolveTrustProxy({ NODE_ENV: "production" })).toBe(1);
    expect(resolveTrustProxy({ NODE_ENV: "development" })).toBe(false);
  });

  it("honours explicit TRUST_PROXY values", () => {
    expect(resolveTrustProxy({ TRUST_PROXY: "2" })).toBe(2);
    expect(resolveTrustProxy({ TRUST_PROXY: "false", NODE_ENV: "production" })).toBe(false);
    expect(resolveTrustProxy({ TRUST_PROXY: "true" })).toBe(true);
  });
});

describe("rate limiter", () => {
  it("returns 429 with Retry-After and a Hebrew message once the limit is exceeded", async () => {
    const app = express();
    app.use(createRateLimiter({ windowMs: 60_000, max: 2, message: "יותר מדי בקשות" }));
    app.get("/x", (_req, res) => res.json({ ok: true }));

    await request(app).get("/x").expect(200);
    await request(app).get("/x").expect(200);
    const limited = await request(app).get("/x").expect(429);
    expect(limited.body.error).toBe("יותר מדי בקשות");
    expect(limited.body.code).toBe("rate_limited");
    expect(Number(limited.headers["retry-after"])).toBeGreaterThanOrEqual(1);
  });

  it("applies the strict limiter to public write routes only, and never to health", async () => {
    expect(isPublicWritePath({ method: "POST", path: "/join-request" })).toBe(true);
    expect(isPublicWritePath({ method: "POST", path: "/document-download/redeem" })).toBe(true);
    expect(isPublicWritePath({ method: "GET", path: "/join-request" })).toBe(false);
    expect(isPublicWritePath({ method: "POST", path: "/profile" })).toBe(false);

    const app = express();
    app.use("/api", ...apiRateLimiters());
    app.post("/api/join-request", (_req, res) => res.json({ ok: true }));
    app.get("/api/health", (_req, res) => res.json({ ok: true }));

    for (let i = 0; i < 30; i += 1) {
      await request(app).post("/api/join-request").expect(200);
    }
    await request(app).post("/api/join-request").expect(429);
    for (let i = 0; i < 5; i += 1) {
      await request(app).get("/api/health").expect(200);
    }
  });
});
