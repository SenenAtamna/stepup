import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { capabilityAvailable, resolveCapabilities, optionalCapabilities } from "@workspace/stepup-catalog/organization-capabilities";
import { loadOrganizationCapabilities, requireOrganizationCapability } from "../src/lib/organization-capabilities";
const fixture = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: fixture.createClient }));
vi.mock("@workspace/stepup-catalog/organization-capabilities", async (original) => ({
  ...await original<object>(), optionalCapabilities: [],
}));
import router from "../src/routes/organization-capabilities";

const extra = { key: "fixture_extra", label: "Test only" };
function database(enabled = true, fail = false) {
  return {
    from(table: string) {
      let organizationId = "";
      const query = {
        select: () => query,
        eq: (_key: string, value: string) => { organizationId = value; return query; },
        then: (resolve: (value: any) => unknown) => Promise.resolve({
          error: fail ? new Error("offline") : null,
          data: table === "organization_capability_registry" ? [{ key: extra.key, default_enabled: false }]
            : organizationId === "a" ? [{ capability_key: extra.key, enabled }] : [],
        }).then(resolve),
      };
      return query;
    },
  } as any;
}
afterEach(() => { (optionalCapabilities as any[]).splice(0); vi.restoreAllMocks(); });
describe("effective capability enforcement", () => {
  it("supports an empty fixture registry and denies unknown keys", async () => {
    expect(optionalCapabilities).toEqual([]);
    expect(resolveCapabilities("new", {}, []).optional).toEqual({});
    expect(resolveCapabilities("new", {}).optional.ecological_iep).toBe(true);
    expect(resolveCapabilities("new", { ecological_iep: false }).optional.ecological_iep).toBe(false);
    await expect(requireOrganizationCapability(database(), "a", "unknown")).rejects.toMatchObject({ status: 403 });
    expect(capabilityAvailable(resolveCapabilities("a", { unknown: true }), "a", "unknown")).toBe(false);
  });
  it("resolves explicit defaults, overrides and tenant mismatch without role escalation", async () => {
    const policy = await loadOrganizationCapabilities(database(), "a", [extra]);
    expect(capabilityAvailable(policy, "a", extra.key)).toBe(true);
    expect(capabilityAvailable(policy, "b", extra.key)).toBe(false);
    expect(resolveCapabilities("b", {}, [extra]).optional[extra.key]).toBe(false);
    expect(resolveCapabilities("b", {}, [{ ...extra, defaultEnabled: true }]).optional[extra.key]).toBe(true);
    expect(resolveCapabilities("b", { [extra.key]: false }, [{ ...extra, defaultEnabled: true }]).optional[extra.key]).toBe(false);
  });
  it("denies disabled operations and unavailable configuration", async () => {
    await expect(requireOrganizationCapability(database(false), "a", extra.key, [extra])).rejects.toMatchObject({ status: 403 });
    await expect(requireOrganizationCapability(database(true, true), "a", extra.key, [extra])).rejects.toMatchObject({ status: 503 });
    await expect(loadOrganizationCapabilities(database(), "a", [{ ...extra, defaultEnabled: true }])).rejects.toMatchObject({ status: 503 });
  });
  it("protects a representative direct API operation for a multi-membership user", async () => {
    const app = express();
    // Test-only route: tenant authorization remains independent of capabilities.
    app.get("/extra/:org", async (req, res) => {
      if (!["a", "b"].includes(req.params.org)) { res.sendStatus(403); return; }
      if (req.headers["x-role"] !== "manager") { res.sendStatus(403); return; }
      try {
        await requireOrganizationCapability(database(), req.params.org, extra.key, [extra]);
        res.json({ organization: req.params.org, data: "preserved" });
      } catch (error: any) { res.status(error.status).json({ code: error.code }); }
    });
    const server = app.listen(0);
    const base = `http://127.0.0.1:${(server.address() as any).port}`;
    try {
      expect((await fetch(`${base}/extra/a`, { headers: { "x-role": "manager" } })).status).toBe(200);
      expect((await fetch(`${base}/extra/b`, { headers: { "x-role": "manager" } })).status).toBe(403);
      expect((await fetch(`${base}/extra/c`, { headers: { "x-role": "manager" } })).status).toBe(403);
      expect((await fetch(`${base}/extra/a`, { headers: { "x-role": "therapist" } })).status).toBe(403);
    } finally { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); }
  });
});

describe("platform configuration endpoints", () => {
  it("rejects manager/therapist writes and unknown keys; accepts admin reads", async () => {
    process.env.VITE_SUPABASE_URL = "https://supabase.test";
    process.env.VITE_SUPABASE_ANON_KEY = "anon";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    let isAdmin = false;
    let enabled = false;
    const rpc = vi.fn(async (_name, args) => { enabled = args.p_overrides.fixture_extra; return { error: null }; });
    fixture.createClient.mockImplementation(() => ({
      auth: { getUser: async () => ({ data: { user: { id: "user" } } }) }, rpc,
      from: (table: string) => {
        const query = { select: () => query, eq: () => query,
          maybeSingle: async () => ({ data: table === "profiles" ? { is_admin: isAdmin } : { id: "org" } }),
          then: (resolve: (value: unknown) => unknown) => Promise.resolve({
            data: table === "organization_capability_registry" ? [{ key: extra.key, default_enabled: false }]
              : [{ capability_key: extra.key, enabled }], error: null,
          }).then(resolve),
        };
        return query;
      },
    }));
    const app = express(); app.use(express.json()); app.use(router);
    const server = app.listen(0);
    const url = `http://127.0.0.1:${(server.address() as any).port}/admin/organizations/00000000-0000-0000-0000-000000000001/capabilities`;
    const headers = { Authorization: "Bearer test", "Content-Type": "application/json" };
    try {
      expect((await fetch(url)).status).toBe(401);
      expect((await fetch(url, { headers })).status).toBe(403);
      expect((await fetch(url, { method: "PUT", headers, body: '{"overrides":{}}' })).status).toBe(403);
      isAdmin = true;
      const response = await fetch(url, { headers });
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect((await response.json()).optional).toEqual({});
      expect((await fetch(url, { method: "PUT", headers, body: '{"overrides":{"unknown":true}}' })).status).toBe(400);
      expect(rpc).not.toHaveBeenCalled();
      (optionalCapabilities as any[]).push(extra);
      const saved = await fetch(url, { method: "PUT", headers, body: '{"overrides":{"fixture_extra":true}}' });
      expect(saved.status).toBe(200);
      expect((await saved.json()).optional.fixture_extra).toBe(true);
      expect(rpc).toHaveBeenCalledWith("set_organization_capabilities", {
        p_organization_id: "00000000-0000-0000-0000-000000000001", p_overrides: { fixture_extra: true },
      });
      expect((await (await fetch(url, { headers })).json()).optional.fixture_extra).toBe(true);
    } finally { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); }
  });
});
