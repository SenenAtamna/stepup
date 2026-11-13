import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyEcoContext, emptyEcoContribution } from "@workspace/stepup-catalog/ecological-types";
const fixture = vi.hoisted(() => ({
  rpc: vi.fn(), from: vi.fn(), model: vi.fn(), subscription: vi.fn(), release: vi.fn(), claim: vi.fn(), manager: false,
  settingType: "special_ed_kindergarten" as string | null,
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({
  auth: { getUser: async () => ({ data: { user: { id: "verified-user" } }, error: null }) }, rpc: fixture.rpc, from: fixture.from,
}) }));
vi.mock("../src/routes/smart-content/engine", () => ({ callOpenAIWithRetry: fixture.model }));
vi.mock("../src/lib/subscription", () => ({ checkSubscriptionAccess: fixture.subscription }));
vi.mock("../src/lib/organization-document-work", () => ({ claimOrganizationDocumentWork: fixture.claim }));
vi.mock("@workspace/integrations-openai-ai-server", () => ({ getOpenAIFastModel: () => "fixture" }));
import router from "../src/routes/organization-ecological";
const org = "10000000-0000-4000-8000-000000000001";
const child = "20000000-0000-4000-8000-000000000001";
const raw = () => ({
  manager: fixture.manager, canContribute: !fixture.manager, profession: "occupational_therapist",
  currentUserId: "verified-user", organizationId: org, child: { name: "Fixture", age: 6 },
  configVersion: 0, environments: null, plans: [], team: [],
  contributions: [{ id: "source", author_id: "verified-user", author_name: "Fixture", profession: "occupational_therapist",
    version: 1, organization_id: org, child_id: child, school_year: "2026", period: "beginning", created_at: "2026-11-12",
    content: { ...emptyEcoContribution(), domainEvidence: { ot_sensory_regulation: "Recorded observation" } } }],
});
let server: ReturnType<ReturnType<typeof express>["listen"]>;
let url: string;
const headers = { authorization: "Bearer fixture", "x-organization-id": org, "content-type": "application/json" };
beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://fixture.invalid");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "fixture");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture");
  vi.clearAllMocks(); fixture.manager = false; fixture.settingType = "special_ed_kindergarten";
  fixture.rpc.mockImplementation(async () => ({ data: raw(), error: null }));
  fixture.from.mockImplementation((table: string) => {
    let query: any;
    query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      maybeSingle: vi.fn(async () => ({
        data: table === "school_clinic_child_educational_settings"
          ? { setting_type: fixture.settingType }
          : null,
        error: null,
      })),
    };
    return query;
  });
  fixture.subscription.mockResolvedValue({ allowed: true });
  fixture.claim.mockResolvedValue(fixture.release);
  fixture.release.mockResolvedValue(undefined);
  fixture.model.mockResolvedValue({ candidateIds: [] });
  const app = express(); app.use(express.json()); app.use(router);
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as any).port}/school-clinic/children/${child}/ecological?schoolYear=2026&period=beginning`;
});
afterEach(async () => { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); vi.unstubAllEnvs(); });
const post = (body: unknown) => fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
describe("ecological HTTP boundary", () => {
  it("saves dated progress without AI, using server identity and a final plan only", async () => {
    const plan = { id: "30000000-0000-4000-8000-000000000001", organization_id: org, child_id: child,
      school_year: "2026", period: "beginning", status: "final", content: { goals: [{ candidateId: "goal" }] } };
    fixture.rpc.mockImplementation(async (_name, args) => ({ data: args.p_action === "read" ? { ...raw(), plans: [plan] } : { ok: true }, error: null }));
    const body = { action: "progress", entryId: "40000000-0000-4000-8000-000000000001", planId: plan.id,
      goalIndex: 0, objectiveIndex: null, observedOn: "2026-01-01", note: " observed ", author_id: "forged" };
    expect((await post(body)).status).toBe(200);
    const args = fixture.rpc.mock.calls.find(([, args]) => args.p_action === "progress")![1];
    expect(args.p_actor).toBe("verified-user");
    expect(args.p_payload.note).toBe("observed");
    expect(args.p_payload).not.toHaveProperty("author_id");
    expect(fixture.model).not.toHaveBeenCalled();
    for (const invalid of [{ goalIndex: -1 }, { goalIndex: 9 }, { objectiveIndex: 0 }, { note: " " }, { note: "x".repeat(4001) }, { observedOn: "2026-02-30" }, { observedOn: "2999-01-01" }, { planId: "other" }]) {
      expect((await post({ ...body, ...invalid })).status).toBe(400);
    }
    plan.status = "draft";
    // Managers can read drafts, but progress still requires a finalized plan.
    fixture.manager = true;
    expect((await post(body)).status).toBe(400);
  });
  it("rejects history rows outside the authorized child, organization, year, period, or viewer visibility", async () => {
    const saved = { organization_id: org, child_id: child, school_year: "2026", period: "beginning", status: "final" };
    for (const override of [
      { organization_id: "other" }, { child_id: "other" }, { school_year: "2025" },
      { period: "end" }, { status: "draft" },
    ]) {
      fixture.rpc.mockResolvedValue({ data: { ...raw(), plans: [{ ...saved, ...override }] }, error: null });
      const response = await fetch(url, { headers });
      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe("eco_forbidden");
    }
  });
  it("requires authentication and explicit organization/year/period, with no-cache results", async () => {
    expect((await fetch(url)).status).toBe(401);
    expect((await fetch(url.split("?")[0], { headers })).status).toBe(400);
    const response = await fetch(url, { headers });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(fixture.rpc.mock.calls[0][1]).toMatchObject({ p_actor: "verified-user", p_org: org, p_child: child, p_year: "2026", p_period: "beginning" });
  });
  it("denies therapist direct generation/finalization and teacher permission grants", async () => {
    for (const action of ["draft", "plan", "teacher", "configuration"]) {
      const response = await post({ action, sourceIds: ["source"], status: "final" });
      expect(response.status).toBe(403);
    }
    expect(fixture.model).not.toHaveBeenCalled();
    expect(fixture.claim).not.toHaveBeenCalled();
  });
  it("fails closed for disabled capability or missing schema", async () => {
    fixture.rpc.mockResolvedValue({ error: { code: "42501" } });
    expect((await fetch(url, { headers })).status).toBe(403);
    fixture.rpc.mockResolvedValue({ error: { code: "PGRST202" } });
    expect((await fetch(url, { headers })).status).toBe(503);
  });
  it("blocks ecological writes for every setting without the approved shared TALA", async () => {
    for (const settingType of [
      "rehabilitative_daycare",
      "special_ed_class_in_regular_school",
      "special_ed_school",
      "mainstream_personal_eligibility",
      "mainstream_institutional_inclusion",
      null,
    ]) {
      fixture.settingType = settingType;
      const response = await post({ action: "progress" });
      expect(response.status).toBe(409);
    }
    expect(fixture.rpc.mock.calls.every(([, args]) => args.p_action === "read")).toBe(true);
  });
  it("blocks ecological reads and downloads when the child setting has no approved shared TALA", async () => {
    fixture.settingType = "special_ed_class_in_regular_school";
    const response = await fetch(url, { headers });
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("eco_setting_mismatch");
    expect(fixture.rpc).toHaveBeenCalledOnce();

    fixture.rpc.mockClear();
    const downloadUrl = `${url.split("?")[0]}/30000000-0000-4000-8000-000000000001/docx?schoolYear=2026&period=beginning`;
    const download = await fetch(downloadUrl, { headers });
    expect(download.status).toBe(409);
    expect((await download.json()).code).toBe("eco_setting_mismatch");
    expect(fixture.rpc).toHaveBeenCalledOnce();
  });
  it("preserves subscription and deletion gates", async () => {
    fixture.manager = true;
    fixture.subscription.mockResolvedValue({ allowed: false, status: 403, payload: { error: "blocked", message: "blocked" } });
    expect((await post({ action: "draft", sourceIds: ["source"] })).status).toBe(403);
    expect(fixture.model).not.toHaveBeenCalled();
    fixture.subscription.mockResolvedValue({ allowed: true });
    fixture.claim.mockResolvedValue(null);
    expect((await post({ action: "draft", sourceIds: ["source"] })).status).toBe(409);
  });
  it("rejects invented AI findings and never sends child narratives to AI", async () => {
    fixture.manager = true;
    fixture.model.mockResolvedValue({ candidateIds: [], findings: "invented diagnosis" });
    expect((await post({ action: "draft", sourceIds: ["source"] })).status).toBe(502);
    const prompt = fixture.model.mock.calls[0][1];
    expect(prompt).not.toContain("Recorded observation");
    expect(prompt).not.toContain("Fixture");
    expect(fixture.release).toHaveBeenCalledOnce();
  });
  it("rechecks role and selected sources after asynchronous generation", async () => {
    fixture.manager = true;
    fixture.model.mockImplementationOnce(async () => { fixture.manager = false; return { candidateIds: [] }; });
    expect((await post({ action: "draft", sourceIds: ["source"] })).status).toBe(403);
    fixture.manager = true;
    fixture.model.mockImplementationOnce(async () => {
      fixture.rpc.mockResolvedValue({ data: { ...raw(), contributions: [] }, error: null });
      return { candidateIds: [] };
    });
    expect((await post({ action: "draft", sourceIds: ["source"] })).status).toBe(409);
  });
  it("returns an editable draft only and rejects stale configuration/fabricated goals on save", async () => {
    fixture.manager = true;
    const response = await post({ action: "draft", sourceIds: ["source"] });
    expect(response.status).toBe(200);
    expect(fixture.rpc.mock.calls.every(([, args]) => args.p_action === "read")).toBe(true);
    const body = { action: "plan", sourceIds: ["source"], status: "draft", expectedVersion: 0,
      configVersion: 1, context: emptyEcoContext(), goals: [] };
    expect((await post(body)).status).toBe(409);
    expect((await post({ ...body, configVersion: 0, goals: [{ candidateId: "invented" }] })).status).toBe(400);
  });
});
