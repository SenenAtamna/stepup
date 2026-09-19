import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  callOpenAIWithRetry: vi.fn(),
  providerResponses: [] as Array<{ ok: boolean; status: number }>,
  providerRequests: [] as Array<Record<string, unknown>>,
  callerId: "44444444-4444-4444-8444-444444444444",
}));

const PROFILE_IDS = {
  therapistA: "11111111-1111-4111-8111-111111111111",
  therapistB: "22222222-2222-4222-8222-222222222222",
  withoutEmail: "33333333-3333-4333-8333-333333333333",
  admin: "44444444-4444-4444-8444-444444444444",
} as const;

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

vi.mock("../src/routes/smart-content/engine", () => ({
  callOpenAIWithRetry: mocks.callOpenAIWithRetry,
}));

vi.mock("@replit/connectors-sdk", () => ({
  ReplitConnectors: class {
    proxy(
      _provider: string,
      _path: string,
      request: { body: Record<string, unknown> },
    ) {
      mocks.providerRequests.push(request.body);
      return Promise.resolve(
        mocks.providerResponses.shift() ?? { ok: true, status: 200 },
      );
    }
  },
}));

import adminEmailMessagesRouter from "../src/routes/admin-email-messages";
import { markEmailProviderMockedForTests } from "../src/lib/email-delivery";

type Profile = {
  id: string;
  full_name: string;
  email: string | null;
  profession: string | null;
  is_admin: boolean;
};

const profiles: Profile[] = [
  {
    id: PROFILE_IDS.therapistA,
    full_name: "מטפלת א",
    email: "a@example.com",
    profession: "ריפוי בעיסוק",
    is_admin: false,
  },
  {
    id: PROFILE_IDS.therapistB,
    full_name: "מטפל ב",
    email: "b@example.com",
    profession: "קלינאות תקשורת",
    is_admin: false,
  },
  {
    id: PROFILE_IDS.withoutEmail,
    full_name: "מטפל ללא אימייל",
    email: null,
    profession: "חינוך מיוחד",
    is_admin: false,
  },
  {
    id: PROFILE_IDS.admin,
    full_name: "מנהל",
    email: "admin@example.com",
    profession: null,
    is_admin: true,
  },
];

function queryResult<T>(value: T) {
  const chain: Record<string, any> = {
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    order: () => chain,
    maybeSingle: async () => ({ data: value, error: null }),
    then: (resolve: (result: { data: T; error: null }) => unknown) =>
      Promise.resolve({ data: value, error: null }).then(resolve),
  };
  return chain;
}

function fakeSupabase() {
  const admin = {
    from(table: string) {
      if (table === "profiles") {
        return {
          select(selection: string) {
            if (selection === "is_admin") {
              return queryResult({ is_admin: mocks.callerId === PROFILE_IDS.admin });
            }

            const chain = queryResult<Profile[]>([]);
            chain.eq = (column: string, value: unknown) => {
              if (column === "is_admin") {
                chain.then = (resolve: (result: { data: Profile[]; error: null }) => unknown) =>
                  Promise.resolve({
                    data: profiles.filter((profile) => profile.is_admin === value),
                    error: null,
                  }).then(resolve);
              }
              return chain;
            };
            chain.in = (_column: string, ids: string[]) => {
              chain.then = (resolve: (result: { data: Profile[]; error: null }) => unknown) =>
                Promise.resolve({
                  data: profiles.filter(
                    (profile) =>
                      ids.includes(profile.id) &&
                      profile.is_admin === false,
                  ),
                  error: null,
                }).then(resolve);
              return chain;
            };
            return chain;
          },
        };
      }

      if (table === "audit_log") {
        return {
          insert: async () => ({ error: null }),
        };
      }

      throw new Error(`unexpected table ${table}`);
    },
  };

  const caller = {
    auth: {
      getUser: async () => ({
        data: { user: { id: mocks.callerId } },
        error: null,
      }),
    },
  };

  mocks.createClient.mockImplementation((_url: string, key: string) =>
    key === "service-role-key" ? admin : caller,
  );
}

async function startRoute() {
  fakeSupabase();
  process.env.VITE_SUPABASE_URL = "https://supabase.example.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.MAIL_FROM = "StepUp <no-reply@example.com>";
  process.env.EMAIL_DELIVERY_TEST_MODE = "1";
  process.env.EMAIL_DELIVERY_DISABLED = "0";
  markEmailProviderMockedForTests();

  const app = express();
  app.use(express.json());
  app.use((_req, _res, next) => {
    (_req as typeof _req & {
      log: { warn: typeof vi.fn; error: typeof vi.fn };
    }).log = { warn: vi.fn(), error: vi.fn() };
    next();
  });
  app.use(adminEmailMessagesRouter);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("test server did not expose a port");
  }
  return {
    server,
    url: `http://127.0.0.1:${address.port}/admin/email-messages`,
  };
}

async function stopServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

describe("POST /admin/email-messages", () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.providerResponses.length = 0;
    mocks.providerRequests.length = 0;
    mocks.callerId = PROFILE_IDS.admin;
    mocks.callOpenAIWithRetry.mockReset();
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
    delete process.env.MAIL_FROM;
    process.env.EMAIL_DELIVERY_DISABLED = "1";
  });

  it("rejects non-admin callers before returning recipients", async () => {
    mocks.callerId = PROFILE_IDS.therapistA;
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer therapist-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "recipients" }),
    });

    expect(response.status).toBe(403);
  });

  it("rejects non-admin callers before generating an AI draft", async () => {
    mocks.callerId = PROFILE_IDS.therapistA;
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer therapist-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "draft", prompt: "כתבו עדכון קצר" }),
    });

    expect(response.status).toBe(403);
    expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
  });

  it("generates a bounded editable draft without sending email", async () => {
    mocks.callOpenAIWithRetry.mockResolvedValue({
      subject: "עדכון חשוב למטפלים",
      body: "שלום,\nזהו גוף ההודעה שה-AI הציע.",
    });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "draft",
        prompt: "נסחו הודעה קצרה בעברית על עדכון חשוב למטפלים",
        language: "hebrew",
        tone: "professional",
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({
      draft: {
        subject: "עדכון חשוב למטפלים",
        body: "שלום,\nזהו גוף ההודעה שה-AI הציע.",
      },
    });
    expect(mocks.callOpenAIWithRetry).toHaveBeenCalledWith(
      expect.stringContaining("plain-text email draft"),
      expect.stringContaining("Requested language: hebrew"),
      { model: "gpt-5-nano", temperature: 0.4, maxTokens: 1200 },
      "admin_email_draft",
      {},
      expect.objectContaining({
        maxAttempts: 2,
        overallTimeoutMs: 30_000,
        usageContext: { taskType: "admin_email_draft" },
      }),
    );
    expect(mocks.providerRequests).toHaveLength(0);
  });

  it("passes the selected language and tone into the AI draft instructions", async () => {
    mocks.callOpenAIWithRetry.mockResolvedValue({
      subject: "Friendly update",
      body: "Hi therapists,\nHere is a short update.",
    });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "draft",
        prompt: "Write an update about next week's meeting",
        language: "english",
        tone: "friendly",
      }),
    });

    expect(response.status).toBe(200);
    expect(mocks.callOpenAIWithRetry).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining("Requested language: english"),
      expect.any(Object),
      "admin_email_draft",
      {},
      expect.any(Object),
    );
    expect(mocks.callOpenAIWithRetry.mock.calls[0][1]).toContain(
      "Requested tone: friendly",
    );
  });

  it("defaults omitted draft options to Hebrew and professional", async () => {
    mocks.callOpenAIWithRetry.mockResolvedValue({
      subject: "עדכון",
      body: "שלום, זהו עדכון.",
    });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "draft", prompt: "נסחו עדכון קצר" }),
    });

    expect(response.status).toBe(200);
    const draftPrompt = mocks.callOpenAIWithRetry.mock.calls[0][1] as string;
    expect(draftPrompt).toContain("Requested language: hebrew");
    expect(draftPrompt).toContain("Requested tone: professional");
  });

  it("rejects unsupported draft options before calling the provider", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "draft",
        prompt: "נסחו עדכון",
        language: "french",
      }),
    });

    expect(response.status).toBe(400);
    expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
  });

  it("rejects empty or oversized AI writing requests before calling the provider", async () => {
    const route = await startRoute();
    server = route.server;

    const emptyResponse = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "draft", prompt: "   " }),
    });
    expect(emptyResponse.status).toBe(400);

    const oversizedResponse = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "draft", prompt: "א".repeat(4_001) }),
    });
    expect(oversizedResponse.status).toBe(400);
    expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
  });

  it("returns a clear error for malformed AI drafts", async () => {
    mocks.callOpenAIWithRetry.mockResolvedValue({
      subject: "נושא בלבד",
      body: "",
    });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "draft", prompt: "נסחו הודעה" }),
    });
    const json = await response.json();

    expect(response.status).toBe(502);
    expect(json.error).toContain("טיוטה שאינה תקינה");
  });

  it("returns only non-admin recipients with valid email addresses", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "recipients" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.recipients).toEqual([
        expect.objectContaining({ id: PROFILE_IDS.therapistA, email: "a@example.com" }),
      expect.objectContaining({ id: PROFILE_IDS.therapistB, email: "b@example.com" }),
    ]);
    expect(json.recipients).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: PROFILE_IDS.admin }),
        expect.objectContaining({ id: PROFILE_IDS.withoutEmail }),
      ]),
    );
  });

  it("resolves selected emails server-side and reports partial delivery", async () => {
    mocks.providerResponses.push(
      { ok: true, status: 200 },
      { ok: false, status: 500 },
    );
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send",
        recipient_ids: [PROFILE_IDS.therapistA, PROFILE_IDS.therapistB],
        subject: "עדכון חשוב",
        content: "תוכן הודעת בדיקה",
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({ success: false, sent: 1, failed: 1 });
    expect(json.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: PROFILE_IDS.therapistA, sent: true }),
        expect.objectContaining({ id: PROFILE_IDS.therapistB, sent: false }),
      ]),
    );
    expect(mocks.providerRequests).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          to: ["a@example.com"],
          subject: "עדכון חשוב",
          text: "תוכן הודעת בדיקה",
        }),
        expect.objectContaining({
          to: ["b@example.com"],
          subject: "עדכון חשוב",
          text: "תוכן הודעת בדיקה",
        }),
      ]),
    );
  });

  it("rejects a selected administrator or profile without email before sending", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send",
        recipient_ids: [PROFILE_IDS.admin, PROFILE_IDS.withoutEmail],
        subject: "בדיקה",
        content: "תוכן",
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.invalid_recipient_ids).toEqual(
      expect.arrayContaining([PROFILE_IDS.admin, PROFILE_IDS.withoutEmail]),
    );
    expect(mocks.providerRequests).toHaveLength(0);
  });
});