import express from "express";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import metricsRouter from "../src/routes/metrics";

const app = express().use(metricsRouter);
const originalToken = process.env.METRICS_BEARER_TOKEN;

describe("Prometheus metrics access", () => {
  beforeEach(() => {
    delete process.env.METRICS_BEARER_TOKEN;
  });

  afterEach(() => {
    if (originalToken === undefined) {
      delete process.env.METRICS_BEARER_TOKEN;
    } else {
      process.env.METRICS_BEARER_TOKEN = originalToken;
    }
  });

  it("rejects access when no token is configured", async () => {
    await request(app)
      .get("/metrics")
      .expect("WWW-Authenticate", "Bearer")
      .expect(401, { error: "נדרשת הרשאה לצפייה במדדים." });
  });

  it("rejects a missing or incorrect bearer token", async () => {
    process.env.METRICS_BEARER_TOKEN = "test-monitoring-token";

    await request(app)
      .get("/metrics")
      .expect("WWW-Authenticate", "Bearer")
      .expect(401, { error: "נדרשת הרשאה לצפייה במדדים." });

    await request(app)
      .get("/metrics")
      .set("Authorization", "Bearer incorrect-token")
      .expect(401, { error: "נדרשת הרשאה לצפייה במדדים." });
  });

  it("returns Prometheus metrics only with the configured bearer token", async () => {
    process.env.METRICS_BEARER_TOKEN = "test-monitoring-token";

    const response = await request(app)
      .get("/metrics")
      .set("Authorization", "Bearer test-monitoring-token")
      .expect(200)
      .expect("Content-Type", /text\/plain/);

    expect(response.text).toContain("stepup_http_requests_total");
  });
});
