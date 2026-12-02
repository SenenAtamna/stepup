import express, { type Request, type Response, type NextFunction } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sentryErrorHandler } from "../src/lib/sentry";

const sentryMocks = vi.hoisted(() => ({
  captureException: vi.fn(),
}));

vi.mock("../src/lib/sentry", () => ({
  captureException: sentryMocks.captureException,
  sentryErrorHandler: () => (
    error: unknown,
    _req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    sentryMocks.captureException(error);
    next(error);
  },
}));

import { apiErrorHandler, respondWithInternalError } from "../src/lib/http-errors";

const REQUEST_ID = "11111111-1111-4111-8111-111111111111";

function makeTestApp() {
  const logError = vi.fn();
  const logInfo = vi.fn();
  const error = new Error("relation secret_patient_notes does not exist");
  const app = express();

  app.use((req, _res, next) => {
    Object.assign(req, {
      id: REQUEST_ID,
      log: { error: logError, info: logInfo },
    });
    next();
  });
  app.get("/internal-error", (_req, _res, next) => next(error));
  app.get("/caught-internal-error", (req, res) => {
    respondWithInternalError(req, res, error);
  });
  app.get("/database-unavailable", (_req, _res, next) => {
    next(new Error("fetch failed while connecting to the database"));
  });
  app.get("/user-error", (_req, res) => {
    res.status(422).json({ error: "הנתונים אינם תקינים" });
  });
  app.use((_req, _res, next) => {
    next(new Error("unexpected test error"));
  });
  app.use(sentryErrorHandler());
  app.use(apiErrorHandler);

  return { app, error, logError, logInfo };
}

describe("API internal error responses", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns a generic Hebrew 500 with request ID and keeps reporting details server-side", async () => {
    const { app, error, logError } = makeTestApp();
    const response = await request(app).get("/internal-error");

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: "אירעה שגיאה בשרת. נסו שוב.",
      requestId: REQUEST_ID,
    });
    expect(JSON.stringify(response.body)).not.toContain(error.message);
    expect(logError).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: REQUEST_ID, err: error }),
      "Internal API request failed",
    );
    expect(sentryMocks.captureException).toHaveBeenCalledWith(error);
  });

  it("reports caught route failures and returns the same safe response shape", async () => {
    const { app, error, logError } = makeTestApp();
    const response = await request(app).get("/caught-internal-error");

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: "אירעה שגיאה בשרת. נסו שוב.",
      requestId: REQUEST_ID,
    });
    expect(logError).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: REQUEST_ID, err: error }),
      "Internal API request failed",
    );
    expect(sentryMocks.captureException).toHaveBeenCalledWith(
      error,
      "http_route_error",
      expect.objectContaining({ requestId: REQUEST_ID }),
    );
  });

  it("preserves the established database-unavailable 503 response", async () => {
    const { app } = makeTestApp();
    const response = await request(app).get("/database-unavailable");

    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      error: "השירות אינו זמין כרגע. ייתכן שמסד הנתונים מתעורר – אנא נסה שוב בעוד מספר דקות.",
      code: "db_unavailable",
    });
  });

  it("does not rewrite intentional user-facing 4xx responses", async () => {
    const { app } = makeTestApp();
    const response = await request(app).get("/user-error");

    expect(response.status).toBe(422);
    expect(response.body).toEqual({ error: "הנתונים אינם תקינים" });
  });
});
