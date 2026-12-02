import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { respondInternalError } from "../src/lib/http-errors";
import { markSafeRequestStarted } from "../src/lib/safe-structured-logging";

const SECRET_DETAIL =
  'relation "profiles" does not exist; key=sk-test-secret-123 email=person@example.com';

function buildApp() {
  const app = express();
  app.use((req, res, next) => {
    markSafeRequestStarted(req);
    next();
  });
  app.get("/helper", (req, res) => {
    respondInternalError(req, res, new Error(SECRET_DETAIL), "מחיקת המשתמש נכשלה");
  });
  app.get("/helper-default", (req, res) => {
    respondInternalError(req, res, new Error(SECRET_DETAIL));
  });
  app.get("/throws", () => {
    throw new Error(SECRET_DETAIL);
  });
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      respondInternalError(req, res, err);
    },
  );
  return app;
}

describe("respondInternalError", () => {
  it("returns the supplied Hebrew message and a request id, never the error text", async () => {
    const response = await request(buildApp()).get("/helper").expect(500);
    expect(response.body.error).toBe("מחיקת המשתמש נכשלה");
    expect(typeof response.body.requestId).toBe("string");
    expect(JSON.stringify(response.body)).not.toContain("sk-test-secret");
    expect(JSON.stringify(response.body)).not.toContain("profiles");
  });

  it("falls back to a generic Hebrew message", async () => {
    const response = await request(buildApp()).get("/helper-default").expect(500);
    expect(response.body.error).toMatch(/[\u0590-\u05FF]/);
    expect(JSON.stringify(response.body)).not.toContain("person@example.com");
  });

  it("does not leak the message of a thrown error through the global handler", async () => {
    const response = await request(buildApp()).get("/throws").expect(500);
    expect(JSON.stringify(response.body)).not.toContain("sk-test-secret");
    expect(response.body.requestId).toBeTruthy();
  });
});

describe("real app global error handler", () => {
  it("does not expose raw error text for malformed JSON bodies", async () => {
    const { default: app } = await import("../src/app");
    const response = await request(app)
      .post("/api/join-requests")
      .set("Content-Type", "application/json")
      .send("{not json");
    expect(JSON.stringify(response.body)).not.toMatch(/Unexpected token|JSON at position/i);
  });
});
