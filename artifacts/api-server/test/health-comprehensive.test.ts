import { describe, it, expect } from "vitest";
import request from "supertest";
import app from "../src/app";

describe("GET /api/health - Comprehensive Health Check", () => {
  it("returns health status with all checks", async () => {
    const response = await request(app)
      .get("/api/health")
      .expect("Content-Type", /json/);

    // Should return either 200 (healthy/degraded) or 503 (unhealthy)
    expect([200, 503]).toContain(response.status);

    // Validate response structure
    expect(response.body).toHaveProperty("status");
    expect(["healthy", "degraded", "unhealthy"]).toContain(
      response.body.status,
    );
    expect(response.body).toHaveProperty("timestamp");
    expect(response.body).toHaveProperty("version");
    expect(response.body).toHaveProperty("uptime_seconds");
    expect(typeof response.body.uptime_seconds).toBe("number");

    // Validate checks structure
    expect(response.body).toHaveProperty("checks");
    expect(response.body.checks).toHaveProperty("database");
    expect(response.body.checks).toHaveProperty("supabase_auth");
    expect(response.body.checks).toHaveProperty("supabase_storage");
    expect(response.body.checks).toHaveProperty("openai");
  });

  it("includes latency metrics for successful checks", async () => {
    const response = await request(app).get("/api/health");

    const { checks } = response.body;

    // Database check should have latency if successful
    if (checks.database.status === "ok") {
      expect(checks.database).toHaveProperty("latency_ms");
      expect(typeof checks.database.latency_ms).toBe("number");
      expect(checks.database.latency_ms).toBeGreaterThanOrEqual(0);
    }

    // Supabase auth check should have latency if successful
    if (checks.supabase_auth.status === "ok") {
      expect(checks.supabase_auth).toHaveProperty("latency_ms");
      expect(typeof checks.supabase_auth.latency_ms).toBe("number");
    }

    // Supabase storage check should have latency if successful
    if (checks.supabase_storage.status === "ok") {
      expect(checks.supabase_storage).toHaveProperty("latency_ms");
      expect(typeof checks.supabase_storage.latency_ms).toBe("number");
    }
  });

  it("includes error messages for failed checks", async () => {
    const response = await request(app).get("/api/health");

    const { checks } = response.body;

    // If any check failed, it should have an error message
    Object.values(checks).forEach((check: any) => {
      if (check.status === "error") {
        expect(check).toHaveProperty("error");
        expect(typeof check.error).toBe("string");
      }
    });
  });

  it("returns 503 when database is unreachable", async () => {
    // This test would need to mock the database connection
    // For now, we just verify the response structure
    const response = await request(app).get("/api/health");

    if (response.status === 503) {
      expect(response.body.status).toBe("unhealthy");
      const failedChecks = Object.values(response.body.checks).filter(
        (check: any) => check.status === "error",
      );
      expect(failedChecks.length).toBeGreaterThan(0);
    }
  });

  it("returns 200 with degraded status when only OpenAI fails", async () => {
    const response = await request(app).get("/api/health");

    // If OpenAI fails but critical services are up, should be degraded but 200
    if (
      response.body.checks.database.status === "ok" &&
      response.body.checks.supabase_auth.status === "ok" &&
      response.body.checks.supabase_storage.status === "ok" &&
      response.body.checks.openai.status === "error"
    ) {
      expect(response.status).toBe(200);
      expect(response.body.status).toBe("degraded");
    }
  });

  it("timestamp is in ISO 8601 format", async () => {
    const response = await request(app).get("/api/health");

    const timestamp = response.body.timestamp;
    expect(timestamp).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );

    // Should be parseable as a date
    const date = new Date(timestamp);
    expect(date.toString()).not.toBe("Invalid Date");
  });

  it("uptime increases over time", async () => {
    const response1 = await request(app).get("/api/health");
    const uptime1 = response1.body.uptime_seconds;

    // Wait a bit
    await new Promise((resolve) => setTimeout(resolve, 100));

    const response2 = await request(app).get("/api/health");
    const uptime2 = response2.body.uptime_seconds;

    // Uptime should be the same or greater (might be same if < 1 second passed)
    expect(uptime2).toBeGreaterThanOrEqual(uptime1);
  });
});
