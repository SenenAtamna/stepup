import { Router, type IRouter, type Request, type Response } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  GetPrivateEcologicalWorkspaceParams,
  GetPrivateEcologicalWorkspaceQueryParams,
  GetPrivateEcologicalWorkspaceResponse,
  ListPrivateEcologicalAccessParams,
  ListPrivateEcologicalAccessResponse,
  ListPrivateEcologicalSharesResponse,
  RevokePrivateEcologicalAccessParams,
  RevokePrivateEcologicalAccessResponse,
  UpdatePrivateEcologicalWorkspaceBody,
  UpdatePrivateEcologicalWorkspaceParams,
  UpdatePrivateEcologicalWorkspaceQueryParams,
  UpdatePrivateEcologicalWorkspaceResponse,
} from "@workspace/api-zod";
import {
  ECO_QUESTIONNAIRES,
  KINDERGARTEN_ENVIRONMENTS,
} from "@workspace/stepup-catalog/ecological-questionnaires";
import type {
  EcoContribution,
  EcoContributionContent,
  EcoPlan,
  EcoWorkspace,
} from "@workspace/stepup-catalog/ecological-types";
import {
  adaptEcologicalGoalForContext,
  adaptEcologicalTextTree,
  EARLY_CHILDHOOD_OUTPUT,
  isEarlyChildhoodContext,
  requiresQuantitativeSuccessIndicators,
} from "@workspace/stepup-catalog/ecological-output-guidance";
import { checkSubscriptionAccess } from "../lib/subscription";
import {
  buildEcologicalDraft,
  clinicalDomains,
  ecologicalGoalsFromModelSelection,
  EcoError,
  selectedSources,
} from "../lib/ecological-knowledge";
import { applySharedEcologicalGoalRules } from "../lib/ecological-plan-rules";
import {
  expectedVersion,
  validateContext,
  validateContribution,
  validateGoals,
} from "../lib/ecological-validation";
import { enforceAiUsageCap } from "../lib/ai-usage-caps";
import {
  buildEcologicalCandidateSelectionResponseFormat,
  callOpenAIWithRetry,
} from "./smart-content/engine";
import { getOpenAIFastModel } from "@workspace/integrations-openai-ai-server";

const router: IRouter = Router();
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type AuthContext = {
  actor: string;
  caller: SupabaseClient;
  admin: SupabaseClient;
};
type DataRecord = Record<string, unknown>;

function asRecord(value: unknown): DataRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as DataRecord
    : null;
}

function firstRecord(value: unknown): DataRecord | null {
  if (Array.isArray(value)) return asRecord(value[0]);
  return asRecord(value);
}

function stringField(row: DataRecord | null, key: string): string | null {
  const value = row?.[key];
  return typeof value === "string" ? value : null;
}

function pathValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

async function authenticate(req: Request): Promise<AuthContext | null> {
  const authorization = req.headers.authorization;
  const url = process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!authorization?.startsWith("Bearer ") || !url || !anonKey || !serviceKey) return null;

  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await caller.auth.getUser();
  if (error || !data.user) return null;
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { actor: data.user.id, caller, admin };
}

function publicFailure(res: Response, error: unknown): void {
  if (error instanceof EcoError) {
    res.status(error.status).json({ error: error.message, code: error.code });
    return;
  }
  res.status(503).json({
    error: "התל״א האקולוגית הפרטית אינה זמינה כרגע. אפשר לנסות שוב.",
    code: "private_ecological_unavailable",
  });
}

async function requireSubscription(auth: AuthContext, res: Response): Promise<boolean> {
  const subscription = await checkSubscriptionAccess(auth.caller, auth.actor);
  if (subscription.allowed) return true;
  res.status(subscription.status).json(subscription.payload);
  return false;
}

async function callPrivateWork(
  auth: AuthContext,
  childId: string | null,
  schoolYear: string | null,
  period: string | null,
  action: string,
  payload: DataRecord = {},
): Promise<DataRecord> {
  const { data, error } = await auth.admin.rpc("private_ecological_work", {
    p_actor: auth.actor,
    p_child: childId,
    p_year: schoolYear,
    p_period: period,
    p_action: action,
    p_payload: payload,
  });
  if (error) {
    const code = typeof error.code === "string" ? error.code : "unknown";
    if (code === "42501") throw new EcoError(403, "private_ecological_forbidden", "אין לך הרשאה לתל״א האקולוגית הזו.");
    if (code === "P0002") throw new EcoError(404, "private_ecological_not_found", "הגישה אינה זמינה או שכבר הוסרה.");
    if (code === "40001") throw new EcoError(409, "private_ecological_stale", "הנתונים השתנו. יש לרענן ולנסות שוב.");
    if (code === "22023") throw new EcoError(400, "private_ecological_invalid_input", "הנתונים אינם תקינים.");
    throw new EcoError(503, "private_ecological_unavailable", "התל״א האקולוגית הפרטית אינה זמינה כרגע.");
  }
  const result = firstRecord(data);
  if (!result) throw new EcoError(503, "private_ecological_unavailable", "לא ניתן לטעון את התל״א האקולוגית הפרטית.");
  return result;
}

function contributionFromRow(value: unknown): EcoContribution | null {
  const row = asRecord(value);
  const content = asRecord(row?.content);
  if (
    !row || !content
    || typeof row.id !== "string" || typeof row.child_id !== "string"
    || typeof row.school_year !== "string" || typeof row.period !== "string"
    || typeof row.author_id !== "string" || typeof row.author_name !== "string"
    || typeof row.profession !== "string" || typeof row.version !== "number"
    || typeof row.created_at !== "string"
  ) return null;
  return {
    id: row.id,
    organization_id: "",
    child_id: row.child_id,
    school_year: row.school_year,
    period: row.period,
    author_id: row.author_id,
    author_name: row.author_name,
    profession: row.profession,
    version: row.version,
    created_at: row.created_at,
    content: content as unknown as EcoContributionContent,
  };
}

function planFromRow(value: unknown): EcoPlan | null {
  const row = asRecord(value);
  const content = asRecord(row?.content);
  if (
    !row || !content
    || typeof row.id !== "string" || typeof row.version !== "number"
    || typeof row.school_year !== "string" || typeof row.period !== "string"
    || (row.status !== "draft" && row.status !== "final")
    || typeof row.created_at !== "string" || typeof row.owner_id !== "string"
  ) return null;
  const normalizedSources = Array.isArray(content.sources)
    ? content.sources.flatMap((item) => {
      const source = asRecord(item);
      return source && typeof source.id === "string"
        ? [{ ...source, organization_id: "" }]
        : [];
    })
    : [];
  return {
    id: row.id,
    version: row.version,
    school_year: row.school_year,
    period: row.period,
    status: row.status,
    created_at: row.created_at,
    author_name: "בעל/ת התיק",
    content: {
      ...content,
      sources: normalizedSources,
    } as unknown as EcoPlan["content"],
  };
}

type PrivateWorkspace = {
  response: ReturnType<typeof GetPrivateEcologicalWorkspaceResponse.parse>;
  state: EcoWorkspace;
};

async function loadWorkspace(
  auth: AuthContext,
  childId: string,
  schoolYear: string,
  period: string,
): Promise<PrivateWorkspace> {
  const raw = await callPrivateWork(auth, childId, schoolYear, period, "read");
  const child = asRecord(raw.child);
  if (
    !child || typeof child.name !== "string"
    || typeof raw.currentUserId !== "string"
    || typeof raw.authorName !== "string"
    || typeof raw.schoolYear !== "string"
    || typeof raw.period !== "string"
    || (raw.profession !== null && typeof raw.profession !== "string")
    || (typeof child.age !== "number" && child.age !== null)
  ) throw new EcoError(503, "private_ecological_unavailable", "נתוני התל״א האקולוגית אינם תקינים.");

  const contributions = Array.isArray(raw.contributions)
    ? raw.contributions.map(contributionFromRow).filter((item): item is EcoContribution => item !== null)
    : [];
  const plans = Array.isArray(raw.plans)
    ? raw.plans.map(planFromRow).filter((item): item is EcoPlan => item !== null)
    : [];
  const profession = typeof raw.profession === "string" ? raw.profession : null;
  const age = typeof child.age === "number" ? child.age : null;
  const isOwner = raw.isOwner === true;
  const domains = clinicalDomains(profession, age).map((domain) => ({ id: domain.domain_id, label: domain.domain_name }));
  const state: EcoWorkspace = {
    manager: isOwner,
    canContribute: raw.canContribute === true && Boolean(profession && ECO_QUESTIONNAIRES[profession]),
    profession,
    currentUserId: raw.currentUserId,
    organizationId: "",
    child: { name: child.name, age },
    questionnaire: profession ? ECO_QUESTIONNAIRES[profession] ?? null : null,
    domains,
    contributions,
    plans,
    overarchingGoals: [],
    environments: [...KINDERGARTEN_ENVIRONMENTS],
    configVersion: 1,
    team: [],
  };

  const response = GetPrivateEcologicalWorkspaceResponse.parse({
    ...raw,
    domains,
    contributions: contributions.map((item) => ({
      id: item.id,
      child_id: item.child_id,
      school_year: item.school_year,
      period: item.period,
      author_id: item.author_id,
      author_name: item.author_name,
      profession: item.profession,
      version: item.version,
      created_at: item.created_at,
      content: item.content,
    })),
    plans: plans.map((item) => ({
      id: item.id,
      version: item.version,
      school_year: item.school_year,
      period: item.period,
      status: item.status,
      created_at: item.created_at,
      author_name: item.author_name,
      content: item.content,
    })),
  });
  return { response, state };
}

function routeErrorCode(error: unknown): string {
  return error instanceof EcoError ? error.code : "private_ecological_unavailable";
}

router.get("/private-ecological/shared", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  const auth = await authenticate(req);
  if (!auth) {
    res.status(401).json({ error: "יש להתחבר מחדש." });
    return;
  }
  try {
    const result = await callPrivateWork(auth, null, null, null, "shared_list");
    res.json(ListPrivateEcologicalSharesResponse.parse(result));
  } catch (error) {
    req.log?.warn({ code: routeErrorCode(error), action: "shared_list" }, "private_ecological_request_failed");
    publicFailure(res, error);
  }
});

router.get("/children/:childId/private-ecological", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  const auth = await authenticate(req);
  if (!auth) {
    res.status(401).json({ error: "יש להתחבר מחדש." });
    return;
  }
  const params = GetPrivateEcologicalWorkspaceParams.safeParse({ childId: pathValue(req.params.childId) });
  const query = GetPrivateEcologicalWorkspaceQueryParams.safeParse(req.query);
  if (!params.success || !query.success || !uuidPattern.test(params.data?.childId ?? "")) {
    res.status(400).json({ error: "יש לבחור ילד/ה, שנת לימודים ותקופה תקינים." });
    return;
  }
  try {
    const workspace = await loadWorkspace(auth, params.data.childId, query.data.schoolYear, query.data.period);
    res.json(workspace.response);
  } catch (error) {
    req.log?.warn({ code: routeErrorCode(error), action: "read" }, "private_ecological_request_failed");
    publicFailure(res, error);
  }
});

router.post("/children/:childId/private-ecological", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  const auth = await authenticate(req);
  if (!auth) {
    res.status(401).json({ error: "יש להתחבר מחדש." });
    return;
  }
  const params = UpdatePrivateEcologicalWorkspaceParams.safeParse({ childId: pathValue(req.params.childId) });
  const query = UpdatePrivateEcologicalWorkspaceQueryParams.safeParse(req.query);
  const body = UpdatePrivateEcologicalWorkspaceBody.safeParse(req.body);
  if (
    !params.success || !query.success || !body.success
    || !uuidPattern.test(params.data?.childId ?? "")
    || JSON.stringify(req.body).length > 250_000
  ) {
    res.status(400).json({ error: "הנתונים אינם תקינים." });
    return;
  }

  try {
    const { state } = await loadWorkspace(auth, params.data.childId, query.data.schoolYear, query.data.period);
    const input = body.data;
    if (input.action === "contribution") {
      const content = validateContribution(input.content, state);
      await callPrivateWork(
        auth,
        params.data.childId,
        query.data.schoolYear,
        query.data.period,
        "contribution",
        {
          expectedVersion: expectedVersion(input.expectedVersion),
          content,
        },
      );
      res.json(UpdatePrivateEcologicalWorkspaceResponse.parse({ ok: true }));
      return;
    }
    if (!state.manager) throw new EcoError(403, "private_ecological_owner_required", "רק בעל/ת התיק יכול/ה להרכיב ולשמור את התוכנית.");
    if (!(await requireSubscription(auth, res))) return;

    if (input.action === "draft") {
      const selected = selectedSources(state, input.sourceIds);
      const draft = buildEcologicalDraft(state, selected);
      const eligibleCandidates = draft.candidates.filter((candidate) => !candidate.parentCandidateId);
      if (eligibleCandidates.length) {
        if (!(await enforceAiUsageCap(auth.actor, res))) return;
        const output = await callOpenAIWithRetry(
          "Return JSON with candidateIds only. Select only identifiers from the supplied approved JSON professional goals. Short-term objectives are nested under their parent goal and must never be selected as independent goals. Do not write goals, clinical findings, or recommendations. No external knowledge.",
          JSON.stringify({
            candidates: eligibleCandidates.map((candidate) => ({
                id: candidate.id,
                domain: candidate.domainLabel,
                goal: candidate.goal,
                objectives: candidate.objectives,
                activity: candidate.activity,
              })),
          }),
          {
            model: getOpenAIFastModel(),
            temperature: 0,
            maxTokens: 4000,
            responseFormat: buildEcologicalCandidateSelectionResponseFormat(
              eligibleCandidates.map((candidate) => candidate.id),
            ),
          },
          "ecological_candidate_selection",
          undefined,
          {
            maxAttempts: 3,
            overallTimeoutMs: 45_000,
            suppressClinicalContentLogs: true,
            validateDomainOutput: (parsed) => {
              const selected = ecologicalGoalsFromModelSelection(parsed, draft.candidates);
              return selected.length > 0
                ? { valid: true }
                : {
                    valid: false,
                    reasonCode: "ecological_candidates_invalid",
                    technicalRepairInstruction: "Return at least one approved candidate identifier.",
                  };
            },
            usageContext: {
              therapistId: auth.actor,
              childId: params.data.childId,
              taskType: "private_ecological_iep",
            },
          },
        );
        draft.goals = applySharedEcologicalGoalRules(
          ecologicalGoalsFromModelSelection(output, draft.candidates),
          draft.candidates,
          [],
          draft.environments,
        );
      }
      const latest = await loadWorkspace(auth, params.data.childId, query.data.schoolYear, query.data.period);
      if (!latest.state.manager || latest.state.configVersion !== state.configVersion) {
        throw new EcoError(409, "private_ecological_stale", "הגישה או הנתונים השתנו במהלך הכנת הטיוטה. יש לנסות שוב.");
      }
      selectedSources(latest.state, input.sourceIds);
      return void res.json(UpdatePrivateEcologicalWorkspaceResponse.parse({
        content: draft,
        expectedVersion: latest.state.plans.reduce((version, plan) => Math.max(version, plan.version), 0),
      }));
    }

    if (input.action === "plan") {
      const latest = await loadWorkspace(auth, params.data.childId, query.data.schoolYear, query.data.period);
      if (!latest.state.manager) throw new EcoError(403, "private_ecological_owner_required", "רק בעל/ת התיק יכול/ה לשמור את התוכנית.");
      const selected = selectedSources(latest.state, input.sourceIds);
      if (expectedVersion(input.configVersion) !== latest.state.configVersion) {
        throw new EcoError(409, "private_ecological_stale", "הגדרות התוכנית השתנו. יש ליצור טיוטה מחדש.");
      }
      if (input.status !== "draft" && input.status !== "final") {
        throw new EcoError(400, "private_ecological_invalid_input", "סטטוס התוכנית אינו תקין.");
      }
      const draft = buildEcologicalDraft(latest.state, selected);
      draft.context = adaptEcologicalTextTree(
        validateContext(input.context),
        latest.state.child.age,
      );
      const earlyChildhood = isEarlyChildhoodContext(latest.state.child.age);
      draft.goals = applySharedEcologicalGoalRules(
        validateGoals(
          input.goals,
          draft.candidates.map((candidate) => candidate.id),
          [],
          latest.state.environments.map((environment) => environment.id),
          false,
          earlyChildhood ? EARLY_CHILDHOOD_OUTPUT.support_options.map((option) => option.id) : [],
          input.status === "final",
          input.status === "final" && earlyChildhood,
          input.status === "final" && (
            (latest.state.child.age !== null && latest.state.child.age <= 6)
            || requiresQuantitativeSuccessIndicators(undefined)
          ),
          input.status === "final" && earlyChildhood,
        ).map((goal) => adaptEcologicalGoalForContext(goal, latest.state.child.age)),
        draft.candidates,
        [],
        latest.state.environments,
      );
      if (input.status === "final" && (!draft.context.meetingDate || !draft.context.team)) {
        throw new EcoError(400, "private_ecological_review_required", "לפני שמירה כגרסה סופית יש לתעד תאריך ישיבה וצוות.");
      }
      await callPrivateWork(
        auth,
        params.data.childId,
        query.data.schoolYear,
        query.data.period,
        "plan",
        {
          expectedVersion: expectedVersion(input.expectedVersion),
          configVersion: input.configVersion,
          sourceIds: input.sourceIds,
          content: draft,
          status: input.status,
        },
      );
      res.json(UpdatePrivateEcologicalWorkspaceResponse.parse({ ok: true }));
      return;
    }
  } catch (error) {
    req.log?.warn({ code: routeErrorCode(error), action: body.data.action }, "private_ecological_request_failed");
    publicFailure(res, error);
  }
});

router.get("/children/:childId/private-ecological/access", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  const auth = await authenticate(req);
  if (!auth) {
    res.status(401).json({ error: "יש להתחבר מחדש." });
    return;
  }
  const params = ListPrivateEcologicalAccessParams.safeParse({ childId: pathValue(req.params.childId) });
  if (!params.success || !uuidPattern.test(params.data?.childId ?? "")) {
    res.status(400).json({ error: "מזהה הילד/ה אינו תקין." });
    return;
  }
  try {
    const result = await callPrivateWork(auth, params.data.childId, null, null, "access_list");
    res.json(ListPrivateEcologicalAccessResponse.parse(result));
  } catch (error) {
    req.log?.warn({ code: routeErrorCode(error), action: "access_list" }, "private_ecological_request_failed");
    publicFailure(res, error);
  }
});

router.delete("/children/:childId/private-ecological/access/:accessId", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  const auth = await authenticate(req);
  if (!auth) {
    res.status(401).json({ error: "יש להתחבר מחדש." });
    return;
  }
  const params = RevokePrivateEcologicalAccessParams.safeParse({
    childId: pathValue(req.params.childId),
    accessId: pathValue(req.params.accessId),
  });
  if (!params.success || !uuidPattern.test(params.data?.childId ?? "") || !uuidPattern.test(params.data?.accessId ?? "")) {
    res.status(400).json({ error: "פרטי הגישה אינם תקינים." });
    return;
  }
  try {
    const result = await callPrivateWork(
      auth,
      params.data.childId,
      null,
      null,
      "revoke_access",
      { accessId: params.data.accessId },
    );
    res.json(RevokePrivateEcologicalAccessResponse.parse(result));
  } catch (error) {
    req.log?.warn({ code: routeErrorCode(error), action: "revoke_access" }, "private_ecological_request_failed");
    publicFailure(res, error);
  }
});

export default router;
