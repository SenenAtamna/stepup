import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import router from "../src/routes";
import { generateUnsubscribeToken, hashUnsubscribeToken } from "../src/lib/daily-briefing";
import {
  PUBLIC_MOUNT_ALLOWLIST,
  PUBLIC_ROUTE_ALLOWLIST,
  SECRET_PROTECTED_ROUTE_ALLOWLIST,
} from "../src/routes/public-route-allowlist";

const routeAuditMocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  unsubscribeTokens: new Map<string, string>(),
  preferences: new Map<string, boolean>(),
  runDailyBriefings: vi.fn(async () => ({ considered: 0, processed: 0 })),
  runEmailCampaigns: vi.fn(async () => 0),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: routeAuditMocks.createClient,
}));

vi.mock("../src/lib/daily-briefing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/daily-briefing")>();
  return {
    ...actual,
    runDailyTherapistBriefings: routeAuditMocks.runDailyBriefings,
  };
});

vi.mock("../src/routes/admin-email-messages", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/routes/admin-email-messages")>();
  return {
    ...actual,
    runDueAdminEmailCampaigns: routeAuditMocks.runEmailCampaigns,
  };
});

type RuntimeRoute = {
  path: string | string[];
  methods: Record<string, boolean>;
};

type RuntimeLayer = {
  route?: RuntimeRoute;
  handle?: RuntimeRouter;
};

type RuntimeRouter = {
  stack?: RuntimeLayer[];
};

type RegisteredRoute = {
  method: string;
  path: string;
  key: string;
};

type RouteAuditQuery = Promise<{ error: null }> & {
  select: () => RouteAuditQuery;
  eq: (column: string, value: unknown) => RouteAuditQuery;
  update: (values: Record<string, unknown>) => RouteAuditQuery;
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: null }>;
};

function createRouteAuditAdminClient(): SupabaseClient {
  return {
    from(table: string) {
      const filters = new Map<string, unknown>();
      let updateValues: Record<string, unknown> = {};
      const query = Promise.resolve({ error: null }) as unknown as RouteAuditQuery;
      query.select = () => query;
      query.eq = (column, value) => {
        filters.set(column, value);
        if (table === "daily_briefing_preferences" && updateValues.enabled === false) {
          routeAuditMocks.preferences.set(String(filters.get("user_id")), false);
        }
        return query;
      };
      query.update = (values) => {
        updateValues = values;
        return query;
      };
      query.maybeSingle = async () => {
        if (table === "daily_briefing_unsubscribe_tokens") {
          const userId = routeAuditMocks.unsubscribeTokens.get(
            String(filters.get("token_hash")),
          );
          return { data: userId ? { user_id: userId } : null, error: null };
        }
        return { data: null, error: null };
      };
      return query;
    },
  } as unknown as SupabaseClient;
}

function collectRegisteredRoutes(root: RuntimeRouter): RegisteredRoute[] {
  const routes: RegisteredRoute[] = [];
  const visit = (current: RuntimeRouter) => {
    for (const layer of current.stack ?? []) {
      if (layer.route) {
        const paths = Array.isArray(layer.route.path)
          ? layer.route.path
          : [layer.route.path];
        for (const path of paths) {
          for (const [method, enabled] of Object.entries(layer.route.methods)) {
            if (!enabled) continue;
            const upperMethod = method === "_all" ? "GET" : method.toUpperCase();
            routes.push({
              method: upperMethod,
              path,
              key: `${upperMethod} ${path}`,
            });
          }
        }
      } else if (layer.handle?.stack) {
        visit(layer.handle);
      }
    }
  };

  visit(root);
  return routes;
}

function materializePath(path: string): string {
  return path.replace(/:([A-Za-z0-9_]+)/g, "route-audit-id");
}

function sendUnauthenticatedRequest(
  app: Express,
  route: RegisteredRoute,
) {
  const path = `/api${materializePath(route.path)}`;
  const agent = request(app);
  switch (route.method) {
    case "GET":
      return agent.get(path);
    case "HEAD":
      return agent.head(path);
    case "POST":
      return agent.post(path).send({});
    case "PUT":
      return agent.put(path).send({});
    case "PATCH":
      return agent.patch(path).send({});
    case "DELETE":
      return agent.delete(path).send({});
    case "OPTIONS":
      return agent.options(path);
    default:
      throw new Error(`Unsupported registered HTTP method: ${route.method}`);
  }
}

const registeredRoutes = collectRegisteredRoutes(router as unknown as RuntimeRouter);
const publicRouteSet = new Set<string>(PUBLIC_ROUTE_ALLOWLIST);
const secretRouteSet = new Set<string>(SECRET_PROTECTED_ROUTE_ALLOWLIST);
const API_DOCS_MOUNT = "GET /docs/**";
let app: Express;
let originalFetch: typeof fetch;

describe("API route authentication audit", () => {
  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.VITE_SUPABASE_URL = "http://127.0.0.1:1";
    process.env.VITE_SUPABASE_ANON_KEY = "route-audit-anon-only";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "route-audit-service-only";
    process.env.DATABASE_URL = "postgresql://offline:offline@127.0.0.1:1/route_audit";
    process.env.APP_PUBLIC_URL = "https://route-audit.invalid";
    process.env.SCHEDULER_CRON_SECRET = "route-audit-test-secret";
    process.env.ALLOWED_ORIGINS = "https://stepupapp.co";
    process.env.META_CAPI_ACCESS_TOKEN = "";
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY = "";
    process.env.AI_INTEGRATIONS_OPENAI_BASE_URL = "";
    process.env.SESSION_SECRET = "route-auth-audit-test-session-secret";
    routeAuditMocks.createClient.mockImplementation((_url: string, key: string) =>
      key === "route-audit-service-only"
        ? createRouteAuditAdminClient()
        : {
            auth: {
              getUser: async () => ({
                data: { user: null },
                error: new Error("invalid test session"),
              }),
            },
          },
    );

    originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const target = input instanceof URL
        ? input
        : new URL(typeof input === "string" ? input : input.url);
      if (!["127.0.0.1", "localhost", "[::1]"].includes(target.hostname)) {
        throw new Error("External network calls are disabled in route-auth audit tests.");
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    app = (await import("../src/app")).default;
  });

  afterAll(() => {
    if (originalFetch) globalThis.fetch = originalFetch;
  });

  it("keeps the public route allowlist explicit and current", () => {
    const routeKeys = new Set(registeredRoutes.map((route) => route.key));
    const stalePublicRoutes = PUBLIC_ROUTE_ALLOWLIST.filter(
      (route) => !routeKeys.has(route),
    );

    expect(stalePublicRoutes).toEqual([]);
    expect(PUBLIC_MOUNT_ALLOWLIST).toContain(API_DOCS_MOUNT);
    expect(registeredRoutes.length).toBeGreaterThan(0);
  });

  it("blocks every registered non-public route before unauthenticated business logic", async () => {
    const exposedRoutes: string[] = [];

    for (const route of registeredRoutes) {
      if (publicRouteSet.has(route.key)) continue;

      const response = await sendUnauthenticatedRequest(app, route)
        .set("Origin", "https://stepupapp.co")
        .set("Accept", "application/json");

      if (response.status !== 401) {
        exposedRoutes.push(`${route.key} returned ${response.status}`);
      }
    }

    expect(exposedRoutes).toEqual([]);
  });

  it("reaches every allowlisted public route without user authentication", async () => {
    const interceptedRoutes: string[] = [];

    for (const routeKey of PUBLIC_ROUTE_ALLOWLIST) {
      const route = registeredRoutes.find((candidate) => candidate.key === routeKey);
      if (!route) {
        interceptedRoutes.push(`${routeKey} is not registered`);
        continue;
      }

      const response = await sendUnauthenticatedRequest(app, route)
        .set("Origin", "https://stepupapp.co")
        .set("Accept", "application/json");
      if (response.status === 401 && response.body?.error === "יש להתחבר כדי להמשיך.") {
        interceptedRoutes.push(routeKey);
      }
    }

    expect(interceptedRoutes).toEqual([]);
  });

  it("completes the daily-briefing unsubscribe flow through the full app without user auth", async () => {
    const userId = "route-audit-user";
    const token = generateUnsubscribeToken(userId);
    routeAuditMocks.unsubscribeTokens.set(hashUnsubscribeToken(token), userId);
    routeAuditMocks.preferences.set(userId, true);

    const page = await request(app)
      .get("/api/daily-briefing-unsubscribe")
      .query({ token });
    expect(page.status).toBe(200);
    expect(page.type).toContain("html");
    expect(page.text).toContain("אישור ביטול התקציר");

    const result = await request(app)
      .post("/api/daily-briefing-unsubscribe")
      .type("form")
      .send({ token });
    expect(result.status).toBe(200);
    expect(result.text).toContain("התקציר היומי בוטל");
    expect(routeAuditMocks.preferences.get(userId)).toBe(false);
  });

  it("keeps the activation funnel private and rejects unauthenticated requests", async () => {
    const routeKey = "GET /admin/activation-funnel";
    expect(publicRouteSet.has(routeKey)).toBe(false);
    expect(registeredRoutes.some((route) => route.key === routeKey)).toBe(true);

    const response = await request(app)
      .get("/api/admin/activation-funnel")
      .set("Origin", "https://stepupapp.co")
      .set("Accept", "application/json");

    expect(response.status).toBe(401);
  });

  it("keeps the scheduler endpoint out of the public list and rejects requests without its secret", async () => {
    const schedulerRoute = "POST /internal/run-scheduled-jobs";
    expect(secretRouteSet.has(schedulerRoute)).toBe(true);
    expect(publicRouteSet.has(schedulerRoute)).toBe(false);
    expect(registeredRoutes.some((route) => route.key === schedulerRoute)).toBe(true);

    const response = await request(app)
      .post("/api/internal/run-scheduled-jobs")
      .set("Origin", "https://stepupapp.co")
      .set("Accept", "application/json")
      .send({});

    expect(response.status).toBe(401);
    expect(response.body.error).not.toBe("יש להתחבר כדי להמשיך.");
  });

  it("runs the full-app scheduler route with its service secret and without user authentication", async () => {
    const response = await request(app)
      .post("/api/internal/run-scheduled-jobs")
      .set("x-scheduler-secret", "route-audit-test-secret")
      .send({});

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("completed");
    expect(response.body.jobs.daily_briefing.status).toBe("completed");
    expect(response.body.jobs.scheduled_email_campaigns.status).toBe("completed");
  });

  it("keeps protected school-clinic routes behind user authentication", async () => {
    const response = await request(app)
      .get("/api/school-clinic/workspace")
      .set("Accept", "application/json");

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("יש להתחבר כדי להמשיך.");
  });

  it("keeps metrics secret-protected and returns 401 when no bearer secret is configured", async () => {
    const metricsRoute = "GET /metrics";
    expect(secretRouteSet.has(metricsRoute)).toBe(true);
    expect(publicRouteSet.has(metricsRoute)).toBe(false);
    expect(registeredRoutes.some((route) => route.key === metricsRoute)).toBe(true);

    const response = await request(app)
      .get("/api/metrics")
      .set("Origin", "https://stepupapp.co")
      .set("Accept", "application/json");

    expect(response.status).toBe(401);
  });

  it("serves the documented Swagger mount without user authentication", async () => {
    expect(PUBLIC_MOUNT_ALLOWLIST).toContain(API_DOCS_MOUNT);
    const response = await request(app)
      .get("/api/docs/")
      .set("Origin", "https://stepupapp.co");
    expect([200, 301, 302]).toContain(response.status);
  });
});
