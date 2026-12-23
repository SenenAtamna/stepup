import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyEcoContext, emptyEcoContribution } from "@workspace/stepup-catalog/ecological-types";

const fixture = vi.hoisted(() => ({
  rpc: vi.fn(),
  model: vi.fn(),
  owner: true,
  hasEvidence: false,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({
        data: { user: { id: "50000000-0000-4000-8000-000000000001" } },
        error: null,
      }),
    },
    rpc: fixture.rpc,
  }),
}));
vi.mock("../src/lib/subscription", () => ({
  checkSubscriptionAccess: async () => ({ allowed: true }),
}));
vi.mock("../src/lib/ai-usage-caps", () => ({
  enforceAiUsageCap: async () => true,
}));
vi.mock("../src/routes/smart-content/engine", () => ({
  buildEcologicalCandidateSelectionResponseFormat: () => ({ type: "json_schema" }),
  callOpenAIWithRetry: fixture.model,
}));
vi.mock("@workspace/integrations-openai-ai-server", () => ({
  getOpenAIFastModel: () => "fixture-model",
}));

import router from "../src/routes/private-ecological";
import { clinicalDomains } from "../src/lib/ecological-knowledge";

const childId = "20000000-0000-4000-8000-000000000001";
const contributionId = "30000000-0000-4000-8000-000000000001";
const accessId = "40000000-0000-4000-8000-000000000001";
const actorId = "50000000-0000-4000-8000-000000000001";
let server: ReturnType<ReturnType<typeof express>["listen"]>;
let baseUrl: string;
const authHeaders = {
  authorization: "Bearer fixture",
  "content-type": "application/json",
};

function workspace() {
  return {
    role: fixture.owner ? "owner" : "contributor",
    isOwner: fixture.owner,
    canContribute: true,
    currentUserId: actorId,
    profession: "occupational_therapist",
    authorName: "Synthetic user",
    child: { id: childId, name: "Synthetic child", age: 6 },
    schoolYear: "2026-2027",
    period: "beginning",
    configVersion: 1,
    contributions: [{
      id: contributionId,
      child_id: childId,
      school_year: "2026-2027",
      period: "beginning",
      author_id: actorId,
      author_name: "Synthetic user",
      profession: "occupational_therapist",
      version: 1,
      created_at: "2026-12-07T10:00:00.000Z",
      content: {
        ...emptyEcoContribution(),
        domainEvidence: fixture.hasEvidence
          ? { [clinicalDomains("occupational_therapist", 6)[0].domain_id]: "תצפית סינתטית" }
          : {},
      },
    }],
    plans: [],
  };
}

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://fixture.invalid");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "fixture-anon");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-service");
  fixture.owner = true;
  fixture.hasEvidence = false;
  fixture.rpc.mockReset();
  fixture.model.mockReset().mockResolvedValue({ candidateIds: [] });
  fixture.rpc.mockImplementation(async (_name: string, args: Record<string, unknown>) => {
    if (args.p_action === "read") return { data: workspace(), error: null };
    if (args.p_action === "access_list") return { data: { access: [] }, error: null };
    return { data: { ok: true }, error: null };
  });

  const app = express();
  app.use(express.json());
  app.use("/api", router);
  server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server failed to start");
  baseUrl = `http://127.0.0.1:${address.port}/api`;
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  vi.unstubAllEnvs();
});

describe("private ecological TALA API boundary", () => {
  it("uses the candidate-ID response contract for private ecological drafts", async () => {
    fixture.hasEvidence = true;
    const response = await fetch(`${baseUrl}/children/${childId}/private-ecological?schoolYear=2026-2027&period=beginning`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ action: "draft", sourceIds: [contributionId] }),
    });

    expect(response.status).toBe(200);
    expect(fixture.model).toHaveBeenCalledOnce();
    expect(fixture.model.mock.calls[0]?.[3]).toBe("ecological_candidate_selection");
  });

  it("requires a verified user and returns the private workspace without organization access", async () => {
    const unauthenticated = await fetch(`${baseUrl}/children/${childId}/private-ecological?schoolYear=2026-2027&period=beginning`);
    expect(unauthenticated.status).toBe(401);
    expect(fixture.rpc).not.toHaveBeenCalled();

    const response = await fetch(`${baseUrl}/children/${childId}/private-ecological?schoolYear=2026-2027&period=beginning`, {
      headers: authHeaders,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json() as { isOwner: boolean; domains: Array<{ id: string; label: string }> };
    expect(body.isOwner).toBe(true);
    expect(body.domains.length).toBeGreaterThan(0);
    expect(fixture.rpc).toHaveBeenCalledWith("private_ecological_work", expect.objectContaining({
      p_actor: actorId,
      p_child: childId,
      p_action: "read",
      p_year: "2026-2027",
      p_period: "beginning",
    }));
  });

  it("writes a new contribution version only for the verified actor", async () => {
    const response = await fetch(`${baseUrl}/children/${childId}/private-ecological?schoolYear=2026-2027&period=beginning`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        action: "contribution",
        expectedVersion: 1,
        content: emptyEcoContribution(),
      }),
    });
    expect(response.status).toBe(200);
    const write = fixture.rpc.mock.calls.find(([, args]) => (args as Record<string, unknown>).p_action === "contribution");
    expect(write?.[1]).toMatchObject({
      p_actor: actorId,
      p_child: childId,
      p_payload: { expectedVersion: 1 },
    });
    expect(write?.[1]).not.toHaveProperty("p_user_id");
  });

  it("lets only the owner save a separate non-final plan version", async () => {
    const response = await fetch(`${baseUrl}/children/${childId}/private-ecological?schoolYear=2026-2027&period=beginning`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        action: "plan",
        expectedVersion: 0,
        configVersion: 1,
        sourceIds: [contributionId],
        context: emptyEcoContext(),
        goals: [],
        status: "draft",
      }),
    });
    expect(response.status).toBe(200);
    const write = fixture.rpc.mock.calls.find(([, args]) => (args as Record<string, unknown>).p_action === "plan");
    expect(write?.[1]).toMatchObject({
      p_actor: actorId,
      p_child: childId,
      p_payload: { expectedVersion: 0, status: "draft", sourceIds: [contributionId] },
    });
  });

  it("does not allow a contributor to merge or finalize an owner plan", async () => {
    fixture.owner = false;
    const response = await fetch(`${baseUrl}/children/${childId}/private-ecological?schoolYear=2026-2027&period=beginning`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        action: "plan",
        expectedVersion: 0,
        configVersion: 1,
        sourceIds: [contributionId],
        context: {},
        goals: [],
        status: "final",
      }),
    });
    expect(response.status).toBe(403);
    expect(fixture.rpc.mock.calls.some(([, args]) => (args as Record<string, unknown>).p_action === "plan")).toBe(false);
  });

  it("routes participant removal through the owner-authorized RPC", async () => {
    const response = await fetch(`${baseUrl}/children/${childId}/private-ecological/access/${accessId}`, {
      method: "DELETE",
      headers: authHeaders,
    });
    expect(response.status).toBe(200);
    expect(fixture.rpc).toHaveBeenCalledWith("private_ecological_work", expect.objectContaining({
      p_actor: actorId,
      p_child: childId,
      p_action: "revoke_access",
      p_payload: { accessId },
    }));
  });
});
