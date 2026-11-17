import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  captureException,
  clearSentryUser,
  initSentry,
  sanitizeSentryEvent,
  setSentryUser,
} from "../src/lib/sentry";

const sentryMocks = vi.hoisted(() => ({
  init: vi.fn(),
  setUser: vi.fn(),
  setTag: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  withScope: vi.fn(),
  scopeSetTag: vi.fn(),
  scopeSetExtras: vi.fn(),
  nodeProfilingIntegration: vi.fn(),
}));

vi.mock("@sentry/node", () => ({
  init: sentryMocks.init,
  setUser: sentryMocks.setUser,
  setTag: sentryMocks.setTag,
  captureException: sentryMocks.captureException,
  captureMessage: sentryMocks.captureMessage,
  withScope: sentryMocks.withScope,
  startSpan: vi.fn((_options, callback) => callback()),
  getClient: vi.fn(() => ({
    getOptions: vi.fn(() => ({ tracesSampleRate: 0.1 })),
  })),
}));

vi.mock("@sentry/profiling-node", () => ({
  nodeProfilingIntegration: sentryMocks.nodeProfilingIntegration,
}));

const originalDsn = process.env.SENTRY_DSN;

describe("Sentry privacy and error reporting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sentryMocks.withScope.mockImplementation((callback: (scope: unknown) => void) =>
      callback({
        setTag: sentryMocks.scopeSetTag,
        setExtras: sentryMocks.scopeSetExtras,
      }),
    );
  });

  afterEach(() => {
    if (originalDsn === undefined) delete process.env.SENTRY_DSN;
    else process.env.SENTRY_DSN = originalDsn;
  });

  it("sets only role context and clears it on logout", async () => {
    const Sentry = await import("@sentry/node");

    setSentryUser("user-123", false, "org-123");
    expect(Sentry.setUser).toHaveBeenCalledWith({
      id: "user-123",
      segment: "therapist",
    });
    expect(Sentry.setTag).toHaveBeenCalledWith("organization_id", "org-123");

    clearSentryUser();
    expect(Sentry.setUser).toHaveBeenCalledWith(null);
  });

  it("deep-redacts sensitive extras before placing them on the scope", async () => {
    const Sentry = await import("@sentry/node");

    captureException(new Error("processing failed"), "data_processing", {
      child_name: "Ari Example",
      email: "ari@example.test",
      nested: {
        session_notes: "Sensitive clinical notes",
        safe_count: 3,
      },
    });

    expect(Sentry.withScope).toHaveBeenCalled();
    expect(sentryMocks.scopeSetExtras).toHaveBeenCalledWith({
      child_name: "[REDACTED]",
      email: "[REDACTED]",
      nested: {
        session_notes: "[REDACTED]",
        safe_count: 3,
      },
    });
    expect(Sentry.captureException).toHaveBeenCalled();
  });

  it("removes clinical and identifying values from the event before sending", () => {
    const sensitiveValues = [
      "Ari Example",
      "ari@example.test",
      "Sensitive clinical notes",
      "Bearer secret-token",
      "123e4567-e89b-12d3-a456-426614174000",
    ];
    const event = sanitizeSentryEvent({
      message: "Ari Example diagnosis and treatment details",
      logentry: {
        level: "error",
        message: "Ari Example",
        formatted: "Sensitive clinical notes",
        params: ["Ari Example"],
      },
      transaction:
        "POST /api/children/123e4567-e89b-12d3-a456-426614174000/sessions",
      spans: [
        {
          op: "db.query",
          description: "Sensitive clinical notes for Ari Example",
          data: { session_notes: "Sensitive clinical notes" },
          timestamp: 2,
        },
      ],
      user: {
        id: "123e4567-e89b-12d3-a456-426614174000",
        email: "ari@example.test",
        segment: "therapist",
      },
      request: {
        method: "POST",
        url: "https://stepup.test/api/children/123e4567-e89b-12d3-a456-426614174000?email=ari%40example.test",
        headers: {
          Authorization: "Bearer secret-token",
          Cookie: "session=secret-token",
        },
        data: { child_name: "Ari Example" },
      },
      breadcrumbs: [
        {
          timestamp: 1,
          type: "http",
          level: "info",
          category: "http",
          message: "Sensitive clinical notes",
          data: { session_notes: "Sensitive clinical notes" },
        },
      ],
      exception: {
        values: [
          {
            type: "Error",
            value: "Ari Example: Sensitive clinical notes",
            stacktrace: {
              frames: [
                {
                  filename: "api.js",
                  vars: { child_name: "Ari Example" },
                  context_line: "Sensitive clinical notes",
                },
              ],
            },
          },
        ],
      },
      contexts: {
        os: { name: "linux" },
        user: { email: "ari@example.test" },
        clinical: { diagnosis: "sensitive" },
      },
      tags: {
        environment: "test",
        organization_id: "org-123",
      },
      extra: { free_text: "Sensitive clinical notes" },
      fingerprint: ["Ari Example"],
    });

    const serialized = JSON.stringify(event);
    for (const value of sensitiveValues) {
      expect(serialized).not.toContain(value);
    }
    expect(event.message).toBe("[REDACTED]");
    expect(event.logentry).toEqual({
      level: "error",
      message: "[REDACTED]",
      formatted: "[REDACTED]",
    });
    expect(event.transaction).toBe("POST [route]");
    expect(event.spans).toEqual([{ op: "db.query", timestamp: 2 }]);
    expect(event.request).toEqual({ method: "POST" });
    expect(event.user).toEqual({ segment: "therapist" });
    expect(event.contexts).toEqual({ os: { name: "linux" } });
    expect(event.tags).toEqual({ environment: "test" });
    expect(event.breadcrumbs).toEqual([
      { timestamp: 1, type: "http", level: "info", category: "http" },
    ]);
    expect(event.exception.values[0].value).toBe("[REDACTED]");
    expect(event.exception.values[0].stacktrace.frames[0]).toEqual({
      filename: "api.js",
    });
    expect(event).not.toHaveProperty("extra");
    expect(event).not.toHaveProperty("fingerprint");
  });

  it("wires the same sanitization to error and transaction events", () => {
    process.env.SENTRY_DSN = "https://public@example.ingest.sentry.io/1";
    initSentry();

    const options = sentryMocks.init.mock.calls[0][0] as {
      beforeSend: (event: any) => any;
      beforeSendTransaction: (event: any) => any;
    };

    expect(options.beforeSend({ message: "private note" }).message).toBe(
      "[REDACTED]",
    );
    expect(
      options.beforeSendTransaction({
        transaction: "GET /api/child/123e4567-e89b-12d3-a456-426614174000",
      }).transaction,
    ).toBe("GET [route]");
  });
});
