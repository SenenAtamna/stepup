import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer, request as httpRequest, type Server } from "node:http";
import { logger } from "../src/lib/logger";
import router, {
  buildMetaCompleteRegistrationEvent,
  buildMetaPageViewEvent,
  normalizeMetaConfigValue,
  normalizeMetaPixelId,
} from "../src/routes/meta-events";

const TEST_EVENT_ID = "a210fd58-7912-4a6c-bba7-40a4db8b5589";

describe("Meta PageView CAPI", () => {
  let server: Server;
  let baseUrl: string;
  let fetchMock: ReturnType<typeof vi.spyOn>;
  let originalToken: string | undefined;

  beforeEach(async () => {
    originalToken = process.env.META_CAPI_ACCESS_TOKEN;
    process.env.META_CAPI_ACCESS_TOKEN = "test-meta-token";

    const app = express();
    app.set("trust proxy", true);
    app.use(express.json());
    app.use(router);
    server = createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server failed to start");
    baseUrl = `http://127.0.0.1:${address.port}`;

    fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ events_received: 1 }),
    } as Response);
  });

  afterEach(async () => {
    fetchMock.mockRestore();
    vi.restoreAllMocks();
    if (originalToken === undefined) delete process.env.META_CAPI_ACCESS_TOKEN;
    else process.env.META_CAPI_ACCESS_TOKEN = originalToken;
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  async function post(
    path: string,
    body: unknown,
    headers: Record<string, string> = {},
  ): Promise<{ status: number; body: unknown }> {
    return new Promise((resolve, reject) => {
      const request = httpRequest(
        `${baseUrl}${path}`,
        {
          method: "POST",
          headers: {
            Origin: "https://stepupapp.co",
            "Content-Type": "application/json",
            "User-Agent": "StepUp test browser",
            ...headers,
          },
        },
        (response) => {
          let responseBody = "";
          response.setEncoding("utf8");
          response.on("data", (chunk) => {
            responseBody += chunk;
          });
          response.on("end", () => {
            resolve({
              status: response.statusCode ?? 0,
              body: responseBody ? JSON.parse(responseBody) : null,
            });
          });
        },
      );
      request.on("error", reject);
      request.end(JSON.stringify(body));
    });
  }

  it("sends a consented PageView with the shared dedup ID and only browser identifiers", async () => {
    const result = await post("/meta/page-view", {
      eventId: TEST_EVENT_ID,
      path: "/join",
      consentAccepted: true,
      fbp: "fb.1.1730000000000.456789",
      fbc: "fb.1.1730000000000.AbCdEf123456",
    });

    expect(result.status).toBe(202);
    expect(result.body).toEqual({ accepted: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://graph.facebook.com/v26.0/2079210152718617/events?access_token=test-meta-token",
    );

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    const payload = JSON.parse(init.body as string);
    expect(payload.data).toEqual([
      buildMetaPageViewEvent(
        {
          eventId: TEST_EVENT_ID,
          path: "/join",
        },
        {
          userAgent: "StepUp test browser",
          ipAddress: "127.0.0.1",
          fbp: "fb.1.1730000000000.456789",
          fbc: "fb.1.1730000000000.AbCdEf123456",
        },
      ),
    ]);
    expect(payload.data[0].event_id).toBe(TEST_EVENT_ID);
    expect(Number.isSafeInteger(payload.data[0].event_time)).toBe(true);
    expect(payload.data[0].event_source_url).toBe("https://stepupapp.co/join");
    expect(payload.data[0].action_source).toBe("website");
    expect(payload.data[0].user_data).not.toHaveProperty("em");
    expect(payload.data[0].user_data).not.toHaveProperty("ph");
    expect(payload.data[0].user_data.client_ip_address).toBe("127.0.0.1");
  });

  it("sends a consented CompleteRegistration with a fixed join URL and no signup data", async () => {
    const result = await post("/meta/complete-registration", {
      eventId: TEST_EVENT_ID,
      consentAccepted: true,
      fbp: "fb.1.1730000000000.456789",
      fbc: "fb.1.1730000000000.AbCdEf123456",
    });

    expect(result.status).toBe(202);
    expect(result.body).toEqual({ accepted: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const payload = JSON.parse(init.body as string);
    expect(payload.data).toEqual([
      buildMetaCompleteRegistrationEvent(
        { eventId: TEST_EVENT_ID },
        {
          userAgent: "StepUp test browser",
          ipAddress: "127.0.0.1",
          fbp: "fb.1.1730000000000.456789",
          fbc: "fb.1.1730000000000.AbCdEf123456",
        },
      ),
    ]);
    expect(payload.data[0]).toMatchObject({
      event_name: "CompleteRegistration",
      event_id: TEST_EVENT_ID,
      event_source_url: "https://stepupapp.co/join",
    });
    expect(payload.data[0].user_data).not.toHaveProperty("em");
    expect(payload.data[0].user_data).not.toHaveProperty("ph");
    expect(payload.data[0].user_data.client_ip_address).toBe("127.0.0.1");
    expect(payload.data[0]).not.toHaveProperty("custom_data");
  });

  it("prefers valid body identifiers and still falls back to first-party cookies", async () => {
    const bodyIdentifiers = await post("/meta/page-view", {
      eventId: TEST_EVENT_ID,
      path: "/join",
      consentAccepted: true,
      fbp: "fb.1.1730000000000.111",
      fbc: "fb.1.1730000000000.BodyClick",
    }, {
      Cookie: "_fbp=fb.1.1730000000000.222; _fbc=fb.1.1730000000000.CookieClick",
    });
    expect(bodyIdentifiers.status).toBe(202);
    const bodyPayload = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string);
    expect(bodyPayload.data[0].user_data).toMatchObject({
      fbp: "fb.1.1730000000000.111",
      fbc: "fb.1.1730000000000.BodyClick",
    });

    fetchMock.mockClear();
    const cookieFallback = await post("/meta/complete-registration", {
      eventId: TEST_EVENT_ID,
      consentAccepted: true,
    }, {
      Cookie: "_fbp=fb.1.1730000000000.333; _fbc=fb.1.1730000000000.CookieClick",
    });
    expect(cookieFallback.status).toBe(202);
    const cookiePayload = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string);
    expect(cookiePayload.data[0].user_data).toMatchObject({
      fbp: "fb.1.1730000000000.333",
      fbc: "fb.1.1730000000000.CookieClick",
    });
  });

  it("normalizes the token and pixel identifier without stripping mismatched quotes", async () => {
    process.env.META_CAPI_ACCESS_TOKEN = '  "test-meta-token"  ';
    const result = await post("/meta/page-view", {
      eventId: TEST_EVENT_ID,
      path: "/",
      consentAccepted: true,
    });

    expect(result.status).toBe(202);
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://graph.facebook.com/v26.0/2079210152718617/events?access_token=test-meta-token",
    );
    expect(normalizeMetaConfigValue('  " pixel-id "  ')).toBe("pixel-id");
    expect(normalizeMetaConfigValue('"mismatched\'')).toBe('"mismatched\'');
    expect(normalizeMetaPixelId('  " 2079210152718617 "  ')).toBe("2079210152718617");
    expect(() => normalizeMetaPixelId("not-a-pixel")).toThrow("Invalid Meta pixel identifier");
  });

  it("omits invalid optional cookies and an invalid request IP", async () => {
    const result = await post("/meta/page-view", {
      eventId: TEST_EVENT_ID,
      path: "/pricing",
      consentAccepted: true,
    }, {
      "X-Forwarded-For": "not-an-ip",
      Cookie: "_fbp=bad; _fbc=also-bad",
    });

    expect(result.status).toBe(202);
    const payload = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string);
    expect(payload.data[0].user_data).toEqual({
      client_user_agent: "StepUp test browser",
    });
  });

  it("logs only safe Graph diagnostics when Meta rejects an event", async () => {
    const warnSpy = vi.spyOn(logger, "warn");
    const rawProviderMessage = "do-not-log-this-provider-message";
    const rawUserAgent = "private-browser-agent";
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({
        error: { message: rawProviderMessage, code: 190, error_subcode: 1234567 },
      }),
    } as Response);

    const result = await post("/meta/page-view", {
      eventId: TEST_EVENT_ID,
      path: "/join",
      consentAccepted: true,
    }, {
      "User-Agent": rawUserAgent,
      "X-Forwarded-For": "203.0.113.10",
    });

    expect(result.status).toBe(502);
    const payload = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string);
    expect(payload.data[0].user_data.client_ip_address).toBe("203.0.113.10");
    const logged = JSON.stringify(warnSpy.mock.calls);
    expect(logged).toContain('"httpStatus":401');
    expect(logged).toContain('"graphErrorCode":190');
    expect(logged).toContain('"graphErrorSubcode":1234567');
    expect(logged).not.toContain(rawProviderMessage);
    expect(logged).not.toContain(rawUserAgent);
    expect(logged).not.toContain("203.0.113.10");
    expect(logged).not.toContain("test-meta-token");
    warnSpy.mockRestore();
  });

  it("rejects non-production origins and invalid request data without contacting Meta", async () => {
    const invalidOrigin = await post("/meta/page-view", {
      eventId: TEST_EVENT_ID,
      path: "/join",
      consentAccepted: true,
    }, { Origin: "https://preview.pike.replit.dev" });
    const unapprovedPath = await post("/meta/page-view", {
      eventId: TEST_EVENT_ID,
      path: "/dashboard",
      consentAccepted: true,
    });
    const noConsent = await post("/meta/page-view", {
      eventId: TEST_EVENT_ID,
      path: "/join",
      consentAccepted: false,
    });
    const registrationWithExtraData = await post("/meta/complete-registration", {
      eventId: TEST_EVENT_ID,
      consentAccepted: true,
      email: "not-accepted@example.test",
    });
    const registrationWithoutConsent = await post("/meta/complete-registration", {
      eventId: TEST_EVENT_ID,
      consentAccepted: false,
    });

    expect(invalidOrigin.status).toBe(403);
    expect(unapprovedPath.status).toBe(400);
    expect(noConsent.status).toBe(400);
    expect(registrationWithExtraData.status).toBe(400);
    expect(registrationWithoutConsent.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails closed when the CAPI token is missing or Meta rejects the event", async () => {
    process.env.META_CAPI_ACCESS_TOKEN = '"test token"';
    const malformedToken = await post("/meta/page-view", {
      eventId: TEST_EVENT_ID,
      path: "/",
      consentAccepted: true,
    });
    expect(malformedToken.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();

    delete process.env.META_CAPI_ACCESS_TOKEN;
    const missingToken = await post("/meta/page-view", {
      eventId: TEST_EVENT_ID,
      path: "/",
      consentAccepted: true,
    });
    expect(missingToken.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();

    process.env.META_CAPI_ACCESS_TOKEN = "test-meta-token";
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ error: { message: "redacted" } }),
    } as Response);
    const rejected = await post("/meta/page-view", {
      eventId: TEST_EVENT_ID,
      path: "/",
      consentAccepted: true,
    });
    expect(rejected.status).toBe(502);
  });
});
