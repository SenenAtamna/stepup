import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  isAdmin: true,
  user: { id: "11111111-1111-4111-8111-111111111111", email_confirmed_at: "2026-01-01T00:00:00.000Z" } as any,
  publicVisible: "false",
  tableCalls: [] as string[],
  rpcError: null as { message: string } | null,
  insertedCancellation: null as Record<string, unknown> | null,
  plans: [] as Array<Record<string, any>>,
  organizations: [] as Array<Record<string, any>>,
  licenses: [] as Array<Record<string, any>>,
  profiles: [] as Array<Record<string, any>>,
  licenseRecord: {
    id: "22222222-2222-4222-8222-222222222222",
    plan_id: "55555555-5555-4555-8555-555555555555",
    seat_limit: 15,
    starts_at: "2026-01-01",
    expires_at: null,
    status: "active",
  } as any,
  licensePlan: { plan_type: "institutional", is_active: true, max_seats: 15 } as any,
  savedLicenses: [] as Array<Record<string, any>>,
  cancellationRequests: [] as Array<Record<string, any>>,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import pricingLicensesRouter, { isLicenseAssignmentEligible } from "../src/routes/pricing-licenses";

function makeChain(resolve: () => { data: any; error: any; count?: number }) {
  const chain: Record<string, any> = {
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => chain,
    update: () => chain,
    upsert: () => chain,
    insert: (row: Record<string, unknown>) => {
      mocks.insertedCancellation = row;
      return chain;
    },
    maybeSingle: async () => resolve(),
    single: async () => resolve(),
    then: (onFulfilled: (value: any) => unknown) => Promise.resolve(resolve()).then(onFulfilled),
  };
  return chain;
}

function configureSupabase() {
  mocks.createClient.mockImplementation((_url: string, key: string) => {
    if (key === "anon-key") {
      return {
        auth: {
          getUser: vi.fn(async () => ({
            data: { user: mocks.user },
            error: mocks.user ? null : new Error("no user"),
          })),
        },
      };
    }
    return {
      from: vi.fn((table: string) => {
        mocks.tableCalls.push(table);
        if (table === "profiles") {
          return {
            select: vi.fn((columns: string) => {
              if (columns === "is_admin") {
                return makeChain(() => ({
                  data: { is_admin: mocks.isAdmin },
                  error: null,
                }));
              }
              if (columns === "id, full_name, email, is_admin") {
                return makeChain(() => ({ data: mocks.profiles, error: null }));
              }
              return makeChain(() => ({ data: { id: mocks.user?.id }, error: null }));
            }),
          };
        }
        if (table === "system_settings") {
          return {
            select: vi.fn(() =>
              makeChain(() => ({ data: { value: mocks.publicVisible }, error: null })),
            ),
            upsert: vi.fn(async (row: Record<string, unknown>) => {
              mocks.publicVisible = String(row.value);
              return { error: null };
            }),
          };
        }
        if (table === "pricing_plans") {
          return {
            select: vi.fn((columns: string) => makeChain(() => ({
              data: columns.startsWith("id, plan_type, is_active") || columns.startsWith("plan_type, is_active")
                ? mocks.licensePlan
                : mocks.plans,
              error: null,
            }))),
            insert: vi.fn((row: Record<string, any>) => {
              const created = { ...row, id: "44444444-4444-4444-8444-444444444444" };
              mocks.plans.push(created);
              return {
                select: vi.fn(() => makeChain(() => ({ data: created, error: null }))),
              };
            }),
          };
        }
        if (table === "institutional_licenses") {
          return {
            select: vi.fn((columns: string) => makeChain(() => ({
              data: columns.startsWith("id, plan_id")
                ? mocks.licenseRecord
                : (mocks.savedLicenses.length ? mocks.savedLicenses : mocks.licenses),
              error: null,
            }))),
            insert: vi.fn((row: Record<string, any>) => {
              const created = {
                ...row,
                id: "66666666-6666-4666-8666-666666666666",
                created_at: "2026-11-21T12:00:00.000Z",
              };
              mocks.savedLicenses.push(created);
              return {
                select: vi.fn(() => makeChain(() => ({ data: created, error: null }))),
              };
            }),
          };
        }
        if (table === "organizations") {
          return { select: vi.fn((columns: string) => makeChain(() => ({
            data: columns === "id" ? { id: "77777777-7777-4777-8777-777777777777" } : mocks.organizations,
            error: null,
          }))) };
        }
        if (table === "organization_members") {
          return {
            select: vi.fn(() => makeChain(() => ({ data: [], error: null }))),
          };
        }
        if (table === "subscription_cancellation_requests") {
          return {
            select: vi.fn(() =>
              makeChain(() => ({ data: mocks.cancellationRequests[0] ?? null, error: null })),
            ),
            insert: vi.fn((row: Record<string, unknown>) => {
              mocks.insertedCancellation = row;
              return {
                select: vi.fn(() => makeChain(() => ({
                  data: {
                    id: "request-1",
                    request_type: row.request_type,
                    requested_at: "2026-11-21T12:00:00.000Z",
                    status: "pending",
                  },
                  error: null,
                }))),
              };
            }),
            update: vi.fn((patch: Record<string, unknown>) => {
              const updated = {
                id: "88888888-8888-4888-8888-888888888888",
                requested_at: "2026-11-21T12:00:00.000Z",
                ...patch,
              };
              return {
                eq: vi.fn(() => ({
                  in: vi.fn(() => ({
                    select: vi.fn(() => makeChain(() => ({ data: updated, error: null }))),
                  })),
                })),
              };
            }),
          };
        }
        throw new Error(`unexpected table ${table}`);
      }),
      rpc: vi.fn(async () => ({ data: null, error: mocks.rpcError })),
    };
  });
}

async function request(path: string, options: {
  method?: string;
  body?: Record<string, unknown>;
  authenticated?: boolean;
} = {}) {
  process.env.VITE_SUPABASE_URL = "https://project.supabase.co";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
  const app = express();
  app.use(express.json());
  app.use(pricingLicensesRouter);
  const server = app.listen(0);
  try {
    const address = server.address() as { port: number };
    const authenticated = options.authenticated !== false;
    if (!authenticated) mocks.user = null;
    return await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method: options.method ?? "GET",
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(authenticated ? { Authorization: "Bearer test-token" } : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

beforeEach(() => {
  mocks.createClient.mockReset();
  mocks.isAdmin = true;
  mocks.user = { id: "11111111-1111-4111-8111-111111111111", email_confirmed_at: "2026-01-01T00:00:00.000Z" };
  mocks.publicVisible = "false";
  mocks.tableCalls = [];
  mocks.rpcError = null;
  mocks.insertedCancellation = null;
  mocks.plans = [];
  mocks.organizations = [];
  mocks.licenses = [];
  mocks.profiles = [];
  mocks.licenseRecord = {
    id: "22222222-2222-4222-8222-222222222222",
    plan_id: "55555555-5555-4555-8555-555555555555",
    seat_limit: 15,
    starts_at: "2026-01-01",
    expires_at: null,
    status: "active",
  };
  mocks.licensePlan = { plan_type: "institutional", is_active: true, max_seats: 15 };
  mocks.savedLicenses = [];
  mocks.cancellationRequests = [];
  configureSupabase();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("pricing and institutional license routes", () => {
  it("fails closed and returns no catalog rows when public pricing is hidden", async () => {
    const response = await request("/pricing-plans");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ visible: false, plans: [] });
    expect(mocks.tableCalls).not.toContain("pricing_plans");
  });

  it("lets an administrator publish the pricing catalog explicitly", async () => {
    const response = await request("/admin/pricing-license-console", {
      method: "POST",
      body: { action: "set_visibility", visible: true },
    });

    expect(response.status).toBe(200);
    expect(mocks.publicVisible).toBe("true");
    expect((await response.json()).state.public_pricing_visible).toBe(true);
  });

  it("does not allow a non-admin to change the public visibility setting", async () => {
    mocks.isAdmin = false;
    const response = await request("/admin/pricing-license-console", {
      method: "POST",
      body: { action: "set_visibility", visible: true },
    });

    expect(response.status).toBe(403);
    expect(mocks.tableCalls).not.toContain("system_settings");
  });

  it("lets an administrator create a validated catalog plan", async () => {
    const response = await request("/admin/pricing-license-console", {
      method: "POST",
      body: {
        action: "save_plan",
        plan: {
          name: "מסלול צוות",
          plan_type: "team",
          price_incl_vat: 250,
          billing_cycle: "monthly",
          max_seats: 10,
          max_children: 20,
          features: ["ניהול צוות"],
          is_active: true,
        },
      },
    });

    expect(response.status).toBe(200);
    expect(mocks.plans).toHaveLength(1);
    expect(mocks.plans[0]).toMatchObject({
      name: "מסלול צוות",
      plan_type: "team",
      created_by: "11111111-1111-4111-8111-111111111111",
    });
    expect((await response.json()).state.plans[0]).toMatchObject({
      name: "מסלול צוות",
      price_incl_vat: 250,
      is_active: true,
    });
  });

  it("creates an institutional license with a seat cap, dates, and optional identifier", async () => {
    mocks.organizations = [{ id: "77777777-7777-4777-8777-777777777777", name: "גן בדיקה" }];
    mocks.licensePlan = {
      id: "55555555-5555-4555-8555-555555555555",
      plan_type: "institutional",
      is_active: true,
      max_seats: 15,
    };
    mocks.plans = [{
      id: "55555555-5555-4555-8555-555555555555",
      name: "מסלול מוסדי",
      plan_type: "institutional",
      is_active: true,
      max_seats: 15,
    }];
    const response = await request("/admin/pricing-license-console", {
      method: "POST",
      body: {
        action: "save_license",
        license: {
          organization_id: "77777777-7777-4777-8777-777777777777",
          institution_identifier: "123456789",
          plan_id: "55555555-5555-4555-8555-555555555555",
          seat_limit: 10,
          starts_at: "2026-11-21",
          expires_at: "2027-08-31",
          status: "active",
          dpa_accepted: true,
        },
      },
    });

    expect(response.status).toBe(200);
    expect(mocks.savedLicenses[0]).toMatchObject({
      organization_id: "77777777-7777-4777-8777-777777777777",
      institution_identifier: "123456789",
      plan_id: "55555555-5555-4555-8555-555555555555",
      seat_limit: 10,
      starts_at: "2026-11-21",
      expires_at: "2027-08-31",
      status: "active",
      created_by: "11111111-1111-4111-8111-111111111111",
    });
  });

  it("translates server seat-limit enforcement into a conflict without writing a membership", async () => {
    mocks.rpcError = { message: "license_seat_limit_reached" };
    const response = await request("/admin/pricing-license-console", {
      method: "POST",
      body: {
        action: "add_member",
        license_id: "22222222-2222-4222-8222-222222222222",
        user_id: "33333333-3333-4333-8333-333333333333",
        role: "member",
      },
    });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "license_seat_limit_reached" });
  });

  it("rejects assigning members to an expired or suspended license", async () => {
    mocks.licenseRecord = { ...mocks.licenseRecord, expires_at: "2026-01-01" };
    const response = await request("/admin/pricing-license-console", {
      method: "POST",
      body: {
        action: "add_member",
        license_id: "22222222-2222-4222-8222-222222222222",
        user_id: "33333333-3333-4333-8333-333333333333",
        role: "member",
      },
    });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "license_inactive" });
    expect(mocks.rpcError).toBeNull();
  });

  it("requires an active license, a valid date range, and an active plan", () => {
    expect(isLicenseAssignmentEligible({
      status: "active",
      starts_at: "2026-11-21",
      expires_at: "2026-11-21",
    }, true, "2026-11-21")).toBe(true);
    expect(isLicenseAssignmentEligible({
      status: "active",
      starts_at: "2026-11-22",
      expires_at: null,
    }, true, "2026-11-21")).toBe(false);
    expect(isLicenseAssignmentEligible({
      status: "active",
      starts_at: "2026-01-01",
      expires_at: "2026-11-20",
    }, true, "2026-11-21")).toBe(false);
    expect(isLicenseAssignmentEligible({
      status: "suspended",
      starts_at: "2026-01-01",
      expires_at: null,
    }, true, "2026-11-21")).toBe(false);
    expect(isLicenseAssignmentEligible({
      status: "active",
      starts_at: "2026-01-01",
      expires_at: null,
    }, false, "2026-11-21")).toBe(false);
  });

  it("records an authenticated cancellation request with a timestamped server response", async () => {
    const response = await request("/account/cancellation-requests", {
      method: "POST",
      body: { request_type: "transaction", details: "בקשת ביטול לבדיקה" },
    });

    expect(response.status).toBe(201);
    expect(mocks.insertedCancellation).toMatchObject({
      user_id: "11111111-1111-4111-8111-111111111111",
      request_type: "transaction",
      details: "בקשת ביטול לבדיקה",
    });
    expect(await response.json()).toMatchObject({
      request: {
        requested_at: "2026-11-21T12:00:00.000Z",
        status: "pending",
      },
      already_pending: false,
    });
  });

  it("requires authentication to submit a cancellation request", async () => {
    const response = await request("/account/cancellation-requests", {
      method: "POST",
      authenticated: false,
      body: { request_type: "subscription" },
    });

    expect(response.status).toBe(401);
  });

  it("lets an administrator update request handling without changing the subscription", async () => {
    const response = await request("/admin/cancellation-requests", {
      method: "POST",
      body: {
        request_id: "88888888-8888-4888-8888-888888888888",
        status: "processing",
      },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      subscription_changed: false,
      request: { status: "processing" },
    });
  });
});
