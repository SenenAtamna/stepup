import { Router, type IRouter, type Request, type Response } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  GetEcologicalWorkspaceParams, GetEcologicalWorkspaceQueryParams,
  UpdateEcologicalWorkspaceBody, GetEcologicalWorkspaceResponse, GetEcologicalDocxParams,
} from "@workspace/api-zod";
import { ECO_QUESTIONNAIRES, KINDERGARTEN_ENVIRONMENTS } from "@workspace/stepup-catalog/ecological-questionnaires";
import {
  adaptEcologicalGoalForContext,
  adaptEcologicalTextTree,
  EARLY_CHILDHOOD_OUTPUT,
  isEarlyChildhoodContext,
  requiresQuantitativeSuccessIndicators,
} from "@workspace/stepup-catalog/ecological-output-guidance";
import type { EcoProfessionalProfileFallback, EcoWorkspace } from "@workspace/stepup-catalog/ecological-types";
import { buildEcologicalDraft, clinicalDomains, ecologicalGoalsFromModelSelection, EcoError, selectedSources } from "../lib/ecological-knowledge";
import { syncApprovedActiveGoalPool } from "../lib/active-goal-pool";
import { applySharedEcologicalGoalRules } from "../lib/ecological-plan-rules";
import { expectedVersion, record, validateContext, validateContribution, validateEnvironments, validateGoals } from "../lib/ecological-validation";
import { buildEcologicalDocx } from "../lib/ecological-docx";
import { hashDeliveryToken } from "../lib/document-delivery-security";
import {
  enqueueOrganizationEcologicalDelivery,
  findOrganizationEcologicalDeliveryByTokenHash,
  organizationEcologicalDeliverySummary,
  revokeOrganizationEcologicalDelivery,
} from "../lib/organization-ecological-deliveries";
import { checkSubscriptionAccess } from "../lib/subscription";
import { enforceAiUsageCap } from "../lib/ai-usage-caps";
import { claimOrganizationDocumentWork } from "../lib/organization-document-work";
import {
  buildEcologicalCandidateSelectionResponseFormat,
  callOpenAIWithRetry,
} from "./smart-content/engine";
import { getOpenAIFastModel } from "@workspace/integrations-openai-ai-server";
import { logger } from "../lib/logger";
import { validateProgress } from "../lib/ecological-progress";
import {
  getEducationalPlanFamily,
  isEducationalSettingType,
  isPrimaryPlanSchemaAvailable,
} from "@workspace/stepup-catalog/educational-settings";

const router: IRouter = Router();
const path = "/school-clinic/children/:childId/ecological";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Scope = { admin: SupabaseClient; actor: string; org: string; child: string; year: string; period: string };

async function authenticate(req: Request): Promise<Scope> {
  const token = req.headers.authorization;
  if (!token?.startsWith("Bearer ")) throw new EcoError(401, "unauthorized", "יש להתחבר מחדש.");
  const org = req.headers["x-organization-id"];
  const params = GetEcologicalWorkspaceParams.safeParse(req.params);
  const query = GetEcologicalWorkspaceQueryParams.safeParse(req.query);
  if (!params.success || !query.success || typeof org !== "string" || !uuid.test(org) || !uuid.test(params.data.childId)) {
    throw new EcoError(400, "eco_invalid_scope", "יש לבחור ארגון, ילד, שנת לימודים ותקופה.");
  }
  const url = process.env.VITE_SUPABASE_URL;
  const anon = process.env.VITE_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon || !service) throw new EcoError(503, "eco_unavailable", "החיבור לנתוני הארגון אינו זמין.");
  const caller = createClient(url, anon, { global: { headers: { Authorization: token } }, auth: { persistSession: false } });
  const { data, error } = await caller.auth.getUser();
  if (error || !data.user) throw new EcoError(401, "unauthorized", "יש להתחבר מחדש.");
  return { admin: createClient(url, service, { auth: { persistSession: false } }), actor: data.user.id,
    org, child: params.data.childId, year: query.data.schoolYear.trim(), period: query.data.period };
}
async function rpc(scope: Scope, action = "read", payload: Record<string, unknown> = {}) {
  const { data, error } = await scope.admin.rpc("organization_ecological_work", {
    p_actor: scope.actor, p_org: scope.org, p_child: scope.child, p_year: scope.year,
    p_period: scope.period, p_action: action, p_payload: payload,
  });
  if (error) {
    if (error.code === "40001") throw new EcoError(409, "eco_stale", "התוכנית או מקורותיה השתנו. יש לרענן ולבחור מחדש; לא בוצעה דריסה.");
    if (error.code === "42501") throw new EcoError(403, "eco_forbidden", "אין הרשאה לפעולה זו, או שהתל״א האקולוגית כבויה בארגון.");
    if (error.code === "22023") throw new EcoError(400, "eco_invalid_input", "חסרים נתונים מתאימים לפעולה.");
    throw new EcoError(503, "eco_setup_required", "התל״א האקולוגית אינה זמינה כרגע. נדרשת בדיקת הגדרת הנתונים.");
  }
  return data;
}
async function requireApprovedPrimarySetting(scope: Scope): Promise<string> {
  const { data: child, error: childError } = await scope.admin
    .from("school_clinic_children")
    .select("active_track")
    .eq("organization_id", scope.org)
    .eq("id", scope.child)
    .maybeSingle();
  if (childError) throw new EcoError(503, "eco_setup_required", "לא ניתן לאמת את המסלול הפעיל של הילד/ה.");
  if (child?.active_track !== "ecological_tala") {
    throw new EcoError(409, "eco_track_mismatch", "המסלול הפעיל של הילד/ה אינו תל״א משותפת. תוכניות קודמות זמינות בארכיון לקריאה בלבד.");
  }
  const { data: setting, error } = await scope.admin
    .from("school_clinic_child_educational_settings")
    .select("setting_type")
    .eq("organization_id", scope.org)
    .eq("child_id", scope.child)
    .eq("school_year", scope.year)
    .maybeSingle();
  if (error) throw new EcoError(503, "eco_setup_required", "לא ניתן לאמת את המסגרת הלימודית של הילד/ה.");
  const settingType = setting?.setting_type;
  if (!isEducationalSettingType(settingType)
    || getEducationalPlanFamily(settingType) !== "tala_shared"
    || !isPrimaryPlanSchemaAvailable(settingType)) {
    throw new EcoError(409, "eco_setting_mismatch", "יש להגדיר לילד/ה מסגרת המתאימה לתל״א משותפת לפני יצירת תוכנית אקולוגית.");
  }
  return settingType;
}
async function workspace(scope: Scope): Promise<EcoWorkspace> {
  const raw = await rpc(scope);
  if (!raw || !Array.isArray(raw.contributions) || !Array.isArray(raw.plans)) throw new EcoError(503, "eco_unavailable", "לא ניתן לטעון את התוכנית.");
  // History comparisons reuse this authorized read; never fetch arbitrary plan IDs.
  // Fail closed if a malformed RPC result escapes its organization/child/term scope.
  if (raw.organizationId !== scope.org || raw.plans.some((plan: Record<string, unknown>) =>
    !plan || plan.organization_id !== scope.org || plan.child_id !== scope.child ||
    plan.school_year !== scope.year || plan.period !== scope.period ||
    (!raw.manager && plan.status !== "final"))) {
    throw new EcoError(403, "eco_forbidden", "אין הרשאה לצפות בגרסאות המבוקשות.");
  }
  const educationalSettingType = await requireApprovedPrimarySetting(scope);
  const { data: overarchingDocument, error: overarchingError } = await scope.admin
    .from("organization_plan_documents")
    .select("content")
    .eq("organization_id", scope.org)
    .eq("child_id", scope.child)
    .eq("document_type", "child_overarching_goals")
    .eq("school_year", scope.year)
    .eq("period", "beginning")
    .eq("status", "submitted")
    .maybeSingle();
  if (overarchingError) {
    throw new EcoError(503, "eco_setup_required", "לא ניתן לטעון את מטרות־העל המאושרות.");
  }
  const repeatSections = record(overarchingDocument?.content ?? {}).repeatSections;
  const goalRows = Array.isArray(record(repeatSections ?? {}).overarching_goals)
    ? record(repeatSections).overarching_goals
    : [];
  const overarchingGoals = goalRows.flatMap((item: unknown) => {
    const row = record(item);
    const values = record(row.values);
    if (typeof row.id !== "string" || typeof values.overarching_goal !== "string" || !values.overarching_goal.trim()) return [];
    return [{
      id: row.id,
      label: `${typeof values.goal_domain === "string" && values.goal_domain ? `${values.goal_domain} · ` : ""}${values.overarching_goal.trim()}`,
      status: typeof values.goal_status === "string" && values.goal_status ? values.goal_status : "פעילה",
    }];
  });
  let goalProposals: EcoWorkspace["goalProposals"] = [];
  if (raw.manager) {
    const [individualPlansResult, assignmentsResult] = await Promise.all([
      scope.admin.from("school_clinic_ieps")
        .select("id, school_year, period, content, source_therapist_id, source_therapist_name, source_profession")
        .eq("organization_id", scope.org).eq("child_id", scope.child)
        .eq("school_year", scope.year).eq("period", scope.period).eq("is_active", true),
      scope.admin.from("school_clinic_child_assignments")
        .select("therapist_id").eq("organization_id", scope.org).eq("child_id", scope.child)
        .eq("status", "פעילה"),
    ]);
    if (individualPlansResult.error || assignmentsResult.error) {
      throw new EcoError(503, "eco_setup_required", "לא ניתן לטעון מטרות מטפלות לבדיקה.");
    }
    const activeTherapistIds = new Set(
      (assignmentsResult.data ?? []).map((assignment: { therapist_id: string }) => assignment.therapist_id),
    );
    goalProposals = (individualPlansResult.data ?? []).flatMap((plan: Record<string, any>) => {
      if (
        typeof plan.source_therapist_id !== "string"
        || !activeTherapistIds.has(plan.source_therapist_id)
        || typeof plan.source_profession !== "string"
      ) return [];
      const content = record(plan.content);
      const goals = Array.isArray(content.goals) ? content.goals : [];
      return goals.flatMap((goal: unknown, index: number) => {
        const item = record(goal);
        if (typeof item.description !== "string" || !item.description.trim()) return [];
        return [{
          id: `${plan.id}:${index}`,
          planId: plan.id,
          schoolYear: String(plan.school_year),
          period: String(plan.period),
          profession: plan.source_profession,
          therapistName: typeof plan.source_therapist_name === "string" ? plan.source_therapist_name : "חבר/ת צוות",
          description: item.description.trim().slice(0, 2000),
          category: typeof item.category === "string" ? item.category.trim().slice(0, 200) : "",
          approvedGoalId: typeof item.approvedGoalId === "string" ? item.approvedGoalId : undefined,
          environmentLabel: typeof item.environmentLabel === "string" ? item.environmentLabel.trim().slice(0, 100) : undefined,
          overarchingGoalId: typeof item.overarchingGoalId === "string" ? item.overarchingGoalId : undefined,
          objectives: textValues(item.objectives),
          indicators: textValues(item.indicators).join(" · "),
          strategies: textValues(item.strategies).join(" · "),
          accommodations: textValues(item.accommodations),
          timeline: typeof item.timeline === "string" ? item.timeline.trim().slice(0, 100) : "",
        }];
      });
    });
  }
  return {
    ...raw, educationalSettingType,
    questionnaire: raw.canContribute && raw.profession ? ECO_QUESTIONNAIRES[raw.profession] || null : null,
    environments: raw.environments || KINDERGARTEN_ENVIRONMENTS,
    domains: clinicalDomains(raw.profession, raw.child.age, educationalSettingType).map((domain) => ({ id: domain.domain_id, label: domain.domain_name })),
    overarchingGoals,
    goalProposals,
  };
}

async function archivedEcologicalPlan(scope: Scope, planId: string) {
  const { data, error } = await scope.admin.rpc("get_organization_child_track_archive", {
    p_organization_id: scope.org,
    p_child_id: scope.child,
    p_actor_id: scope.actor,
  });
  if (error) {
    if (error.code === "42501") throw new EcoError(403, "eco_forbidden", "אין הרשאה לצפות בתוכנית השמורה.");
    throw new EcoError(503, "eco_setup_required", "לא ניתן לטעון את ארכיון התוכניות.");
  }
  const raw = record(data);
  const plans = Array.isArray(raw.ecologicalPlans) ? raw.ecologicalPlans : [];
  return plans.find((plan: Record<string, unknown>) => plan.id === planId) ?? null;
}
function textValues(value: unknown): string[] {
  const values = typeof value === "string" ? [value] : Array.isArray(value) ? value : [];
  return [...new Set(values.flatMap((item) =>
    typeof item === "string" && item.trim() ? [item.trim().slice(0, 2000)] : [],
  ))];
}
function profileMatchesProfession(profileProfession: unknown, professionKey: string): boolean {
  if (typeof profileProfession !== "string") return false;
  const actual = profileProfession.trim().toLocaleLowerCase("he-IL");
  const normalized = actual.replace(/[\s/_־–-]+/g, "");
  const aliases: Record<string, string[]> = {
    kindergarten_teacher: ["גננת", "kindergarten_teacher"],
    speech_language_pathologist: ["קלינאית תקשורת", "קלינאי תקשורת", "קלינאות תקשורת", "speech_language_pathologist"],
    occupational_therapist: ["ריפוי בעיסוק", "מרפאה בעיסוק", "מרפא בעיסוק", "occupational_therapist"],
    physical_therapist: ["פיזיותרפיה", "פיזיותרפיסט", "physical_therapist"],
    emotional_therapist: ["טיפול רגשי", "מטפלת רגשית", "מטפל רגשי", "emotional_therapist"],
    behavior_analyst: ["ניתוח התנהגות", "מנתחת התנהגות", "מנתח התנהגות", "behavior_analyst"],
    class_teacher: ["מחנכת", "מחנך", "class_teacher"],
    special_education_teacher: ["חינוך מיוחד", "הוראה מותאמת", "special_education_teacher"],
  };
  return (aliases[professionKey] || [professionKey]).some((alias) =>
    normalized === alias.toLocaleLowerCase("he-IL").replace(/[\s/_־–-]+/g, ""),
  );
}
async function selectedProfileFallbacks(scope: Scope, sources: EcoWorkspace["contributions"]): Promise<EcoProfessionalProfileFallback[]> {
  const authorIds = [...new Set(sources.map((source) => source.author_id))];
  if (!authorIds.length) return [];
  const { data: assignments, error: assignmentError } = await scope.admin
    .from("school_clinic_child_assignments")
    .select("therapist_id")
    .eq("organization_id", scope.org)
    .eq("child_id", scope.child)
    .eq("status", "פעילה")
    .in("role", ["מובילה", "מטפלת נוספת"])
    .in("therapist_id", authorIds);
  if (assignmentError) throw new EcoError(503, "eco_profile_unavailable", "לא ניתן לאמת את שיוך מקורות התוכנית.");
  const activeAuthorIds = new Set((assignments || []).map((row) => row.therapist_id));
  const activeSources = sources.filter((source) => activeAuthorIds.has(source.author_id));
  if (!activeSources.length) return [];
  const { data: profiles, error: profileError } = await scope.admin
    .from("school_clinic_child_profiles")
    .select("id,therapist_id,profession,content")
    .eq("organization_id", scope.org)
    .eq("child_id", scope.child)
    .in("therapist_id", [...new Set(activeSources.map((source) => source.author_id))]);
  if (profileError) throw new EcoError(503, "eco_profile_unavailable", "לא ניתן לטעון פרופילים מקצועיים של מקורות התוכנית.");

  const matchedProfiles = (profiles || []).flatMap((profile) => {
    const source = activeSources.find((item) =>
      item.author_id === profile.therapist_id && profileMatchesProfession(profile.profession, item.profession));
    if (!source) return [];
    const content = record(profile.content);
    return [{
      id: profile.id as string,
      fallback: {
        sourceId: source.id,
        profession: source.profession,
        strengths: textValues(content.strengths),
        supportFocuses: textValues(content.support_focuses ?? content.supportFocuses ?? content.adaptations),
        homeRecommendations: textValues(
          content.home_recommendations ?? content.homeRecommendations
            ?? content.parent_home_recommendations ?? content.parent_recommendations,
        ),
      } satisfies EcoProfessionalProfileFallback,
    }];
  });
  if (!matchedProfiles.length) return [];
  const { data: ieps, error: iepError } = await scope.admin
    .from("school_clinic_ieps")
    .select("source_profile_id,content")
    .eq("organization_id", scope.org)
    .eq("child_id", scope.child)
    .eq("school_year", scope.year)
    .eq("is_active", true)
    .in("source_profile_id", matchedProfiles.map((profile) => profile.id));
  if (iepError) throw new EcoError(503, "eco_profile_unavailable", "לא ניתן לטעון המלצות בית מהתיק המקצועי.");
  const recommendationsByProfile = new Map<string, string[]>();
  for (const iep of ieps || []) {
    const recommendations = textValues(record(iep.content).parent_recommendations);
    const existing = recommendationsByProfile.get(iep.source_profile_id) || [];
    recommendationsByProfile.set(iep.source_profile_id, [...new Set([...existing, ...recommendations])]);
  }
  return matchedProfiles.map(({ id, fallback }) => ({
    ...fallback,
    homeRecommendations: [...new Set([
      ...fallback.homeRecommendations,
      ...(recommendationsByProfile.get(id) || []),
    ])],
  }));
}
async function billing(scope: Scope) {
  const result = await checkSubscriptionAccess(scope.admin, scope.actor);
  if (!result.allowed) throw new EcoError(result.status, result.payload.error, result.payload.message);
}
function fail(res: Response, error: unknown) {
  if (error instanceof EcoError) res.status(error.status).json({ error: error.message, code: error.code });
  else res.status(503).json({ error: "הפעולה לא הושלמה. אפשר לנסות שוב.", code: "eco_unavailable" });
}
const managerRequired = (state: EcoWorkspace) => {
  if (!state.manager) throw new EcoError(403, "eco_manager_required", "רק מנהלת הארגון יכולה ליצור ולאשר תל״א משותפת.");
};

router.get(path, async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  try { res.json(GetEcologicalWorkspaceResponse.parse(await workspace(await authenticate(req)))); }
  catch (error) { fail(res, error); }
});
router.post(path, async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  let release: (() => Promise<void>) | null = null;
  try {
    const auth = await authenticate(req);
    const parsed = UpdateEcologicalWorkspaceBody.safeParse(req.body);
    if (!parsed.success || JSON.stringify(req.body).length > 250_000) throw new EcoError(400, "eco_invalid_input", "נתונים לא תקינים.");
    const { data: setting, error: settingError } = await auth.admin
      .from("school_clinic_child_educational_settings")
      .select("setting_type")
      .eq("organization_id", auth.org)
      .eq("child_id", auth.child)
      .eq("school_year", auth.year)
      .maybeSingle();
    if (settingError) throw new EcoError(503, "eco_setup_required", "לא ניתן לאמת את המסגרת הלימודית של הילד/ה.");
    if (!isEducationalSettingType(setting?.setting_type)
      || getEducationalPlanFamily(setting.setting_type) !== "tala_shared"
      || !isPrimaryPlanSchemaAvailable(setting.setting_type)) {
      throw new EcoError(409, "eco_setting_mismatch", "יש להגדיר לילד/ה מסגרת המתאימה לתל״א משותפת לפני יצירת תוכנית אקולוגית.");
    }
    // Generated boundary verifies action; focused validators below reject forged data.
    const body = record(req.body);
    const state = await workspace(auth);
    if (body.action === "progress") {
      await rpc(auth, "progress", validateProgress(body, state));
      res.json({ ok: true }); return;
    }
    if (body.action !== "contribution") managerRequired(state);
    if (body.action === "contribution") {
      await rpc(auth, "contribution", { expectedVersion: expectedVersion(body.expectedVersion),
        profession: state.profession, content: validateContribution(body.content, state) });
      res.json({ ok: true }); return;
    }
    if (body.action === "configuration") {
      await rpc(auth, "configuration", { expectedVersion: expectedVersion(body.expectedVersion),
        environments: validateEnvironments(body.environments, state.environments) });
      res.json({ ok: true }); return;
    }
    await billing(auth);
    release = await claimOrganizationDocumentWork(auth.admin, auth.org);
    if (!release) throw new EcoError(409, "eco_deletion_pending", "הארגון נמצא בתהליך מחיקה; לא ניתן ליצור מסמך.");
    const selected = selectedSources(state, body.sourceIds);
    const draft = buildEcologicalDraft(state, selected);
    if (body.action === "draft") {
      const eligibleCandidates = draft.candidates.filter((item) => !item.parentCandidateId);
      if (eligibleCandidates.length) {
        if (!(await enforceAiUsageCap(auth.actor, res))) return;
        // AI sees approved knowledge only, with evidence eligibility already enforced.
        // No names, child narratives, PDF examples or markdown library are sent.
        const output = await callOpenAIWithRetry(
          "Return JSON with candidateIds only. Select only identifiers from the supplied approved JSON professional goals. Short-term objectives are nested under their parent goal and must never be selected as independent goals. Do not write any goals, clinical findings or recommendations. The evidence eligibility has been checked by the application. No external knowledge.",
          JSON.stringify({ candidates: eligibleCandidates.map((item) => ({
            id: item.id, domain: item.domainLabel, goal: item.goal, objectives: item.objectives, activity: item.activity,
          })) }),
          {
            model: getOpenAIFastModel(),
            temperature: 0,
            maxTokens: 4000,
            responseFormat: buildEcologicalCandidateSelectionResponseFormat(
              eligibleCandidates.map((item) => item.id),
            ),
          },
          "ecological_candidate_selection", undefined,
          { maxAttempts: 3, overallTimeoutMs: 45_000, suppressClinicalContentLogs: true,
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
              childId: auth.child,
              taskType: "organization_ecological_iep",
            } },
        );
        draft.goals = applySharedEcologicalGoalRules(
          ecologicalGoalsFromModelSelection(output, draft.candidates),
          draft.candidates,
          draft.overarchingGoals,
          draft.environments,
          draft.educationalSettingType,
        );
      }
      // Recheck membership, assignment, source versions and config after async AI.
      const fresh = await workspace(auth); managerRequired(fresh); await billing(auth);
      const freshSources = selectedSources(fresh, body.sourceIds);
      if (fresh.configVersion !== state.configVersion || JSON.stringify(fresh.child) !== JSON.stringify(state.child)) {
        throw new EcoError(409, "eco_stale", "נתוני התיק השתנו במהלך הכנת הטיוטה. יש לנסות שוב.");
      }
      draft.overarchingGoals = fresh.overarchingGoals;
      draft.professionalProfileFallbacks = await selectedProfileFallbacks(auth, freshSources);
      res.json({ content: draft, expectedVersion: fresh.plans[0]?.version || 0 }); return;
    }
    if (body.action === "plan") {
      if (expectedVersion(body.configVersion) !== state.configVersion) throw new EcoError(409, "eco_stale", "הגדרות הסביבות השתנו. יש ליצור טיוטה מחדש.");
      if (body.status !== "draft" && body.status !== "final") throw new EcoError(400, "eco_invalid_input", "סטטוס תוכנית לא תקין.");
      const fresh = await workspace(auth); managerRequired(fresh); await billing(auth);
      const freshSources = selectedSources(fresh, body.sourceIds);
      const previousPlan = fresh.plans.find((plan) => plan.version === expectedVersion(body.expectedVersion));
      const previousContent = record(previousPlan?.content ?? {});
      const previousDemoLabel = typeof previousContent.demoLabel === "string"
        ? previousContent.demoLabel.trim().slice(0, 300)
        : "";
      if (previousDemoLabel) (draft as unknown as Record<string, unknown>).demoLabel = previousDemoLabel;
      if (previousContent.fictionalDemo === true) {
        (draft as unknown as Record<string, unknown>).fictionalDemo = true;
      }
      draft.context = adaptEcologicalTextTree(
        validateContext(body.context),
        fresh.child.age,
        fresh.educationalSettingType,
      );
      draft.goals = applySharedEcologicalGoalRules(validateGoals(
        body.goals,
        draft.candidates.map((item) => item.id),
        fresh.overarchingGoals.map((goal) => goal.id),
        fresh.environments.map((environment) => environment.id),
        body.status === "final",
        isEarlyChildhoodContext(fresh.child.age, fresh.educationalSettingType)
          ? EARLY_CHILDHOOD_OUTPUT.support_options.map((support) => support.id)
          : [],
        body.status === "final",
        body.status === "final" && isEarlyChildhoodContext(fresh.child.age, fresh.educationalSettingType),
        body.status === "final" && (
          (fresh.child.age !== null && fresh.child.age <= 6)
          || requiresQuantitativeSuccessIndicators(fresh.educationalSettingType)
        ),
        body.status === "final" && isEarlyChildhoodContext(fresh.child.age, fresh.educationalSettingType),
      ).map((goal) => adaptEcologicalGoalForContext(goal, fresh.child.age, fresh.educationalSettingType)),
      draft.candidates,
      fresh.overarchingGoals,
      fresh.environments,
      fresh.educationalSettingType);
      draft.professionalProfileFallbacks = await selectedProfileFallbacks(auth, freshSources);
      draft.overarchingGoals = fresh.overarchingGoals;
      if (body.status === "final" && (!draft.context.meetingDate || !draft.context.team)) {
        throw new EcoError(400, "eco_review_required", "לפני אישור יש לתעד תאריך ישיבה וצוות. אין צורך בחתימות מומצאות.");
      }
      await rpc(auth, "plan", { expectedVersion: expectedVersion(body.expectedVersion),
        configVersion: body.configVersion, sourceIds: body.sourceIds, content: draft, status: body.status });
      if (body.status === "final") {
        try {
          await syncApprovedActiveGoalPool({
            admin: auth.admin,
            organizationId: auth.org,
            childId: auth.child,
            actorId: auth.actor,
            schoolYear: auth.year,
          });
        } catch (syncError) {
          logger.warn({ error: syncError, childId: auth.child }, "Final ecological goals need a pool sync retry");
        }
      }
      res.json({ ok: true }); return;
    }
  } catch (error) { fail(res, error); }
  finally { if (release) await release().catch(() => { logger.warn("ecological_document_work_release_failed"); }); }
});
router.get(`${path}/:planId/docx`, async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const params = GetEcologicalDocxParams.safeParse(req.params);
    if (!params.success || !uuid.test(params.data.planId)) throw new EcoError(400, "eco_invalid_input", "מזהה מסמך לא תקין.");
    const auth = await authenticate(req);
    await billing(auth);
    let plan: EcoWorkspace["plans"][number] | null = null;
    try {
      const state = await workspace(auth);
      plan = state.plans.find((item) => item.id === params.data.planId) ?? null;
    } catch (error) {
      if (!(error instanceof EcoError) || error.code !== "eco_track_mismatch") throw error;
      plan = await archivedEcologicalPlan(auth, params.data.planId) as EcoWorkspace["plans"][number] | null;
    }
    if (!plan) throw new EcoError(404, "eco_not_found", "התוכנית לא נמצאה בתקופה שנבחרה.");
    const buffer = await buildEcologicalDocx(plan);
    // Recheck authorization after document construction; downloads are never public.
    const fresh = await authenticate(req);
    await billing(fresh);
    let stillAvailable = false;
    try {
      const freshWorkspace = await workspace(fresh);
      stillAvailable = freshWorkspace.plans.some((item) => item.id === plan!.id);
    } catch (error) {
      if (!(error instanceof EcoError) || error.code !== "eco_track_mismatch") throw error;
      stillAvailable = Boolean(await archivedEcologicalPlan(fresh, params.data.planId));
    }
    if (!stillAvailable) throw new EcoError(403, "eco_forbidden", "ההרשאה השתנתה.");
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    const filename = `תלא-${plan.school_year}-גרסה-${plan.version}.docx`;
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
    res.send(buffer);
  } catch (error) { fail(res, error); }
});

router.post(`${path}/:planId/delivery`, async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  let release: (() => Promise<void>) | null = null;
  try {
    const params = GetEcologicalDocxParams.safeParse(req.params);
    if (!params.success || !uuid.test(params.data.planId)) throw new EcoError(400, "eco_invalid_input", "מזהה מסמך לא תקין.");
    const auth = await authenticate(req);
    const state = await workspace(auth);
    managerRequired(state);
    await billing(auth);
    release = await claimOrganizationDocumentWork(auth.admin, auth.org);
    if (!release) throw new EcoError(409, "eco_deletion_pending", "הארגון נמצא בתהליך מחיקה; לא ניתן לשלוח מסמך.");
    const fresh = await workspace(auth);
    managerRequired(fresh);
    await billing(auth);
    const plan = fresh.plans.find((item) => item.id === params.data.planId && item.status === "final");
    if (!plan) throw new EcoError(404, "eco_not_found", "התוכנית הסופית לא נמצאה.");
    const delivery = await enqueueOrganizationEcologicalDelivery({
      organizationId: auth.org,
      childId: auth.child,
      planId: plan.id,
      therapistId: auth.actor,
    });
    res.status(202).json({ delivery });
  } catch (error) { fail(res, error); }
  finally { if (release) await release().catch(() => logger.warn("ecological_document_work_release_failed")); }
});

router.delete(`${path}/:planId/delivery`, async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  let release: (() => Promise<void>) | null = null;
  try {
    const params = GetEcologicalDocxParams.safeParse(req.params);
    if (!params.success || !uuid.test(params.data.planId)) throw new EcoError(400, "eco_invalid_input", "מזהה מסמך לא תקין.");
    const auth = await authenticate(req);
    const state = await workspace(auth);
    managerRequired(state);
    release = await claimOrganizationDocumentWork(auth.admin, auth.org);
    if (!release) throw new EcoError(409, "eco_deletion_pending", "הארגון נמצא בתהליך מחיקה; לא ניתן לשנות שליחת מסמך.");
    const fresh = await workspace(auth);
    managerRequired(fresh);
    const plan = fresh.plans.find((item) => item.id === params.data.planId);
    if (!plan) throw new EcoError(404, "eco_not_found", "התוכנית לא נמצאה.");
    const delivery = await revokeOrganizationEcologicalDelivery(auth.org, plan.id, auth.actor);
    if (!delivery) throw new EcoError(404, "eco_delivery_not_found", "לא נמצא קישור פעיל לביטול.");
    res.json({ delivery });
  } catch (error) { fail(res, error); }
  finally { if (release) await release().catch(() => logger.warn("ecological_document_work_release_failed")); }
});

router.post("/school-clinic/organization-ecological-document-download/redeem", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  if (!token || token.length > 512) {
    res.status(400).json({ error: "קישור לא תקין.", code: "eco_invalid_token" });
    return;
  }
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) {
    res.status(401).json({ error: "יש להתחבר כדי להוריד את המסמך.", code: "unauthorized" });
    return;
  }
  try {
    const url = process.env.VITE_SUPABASE_URL;
    const anon = process.env.VITE_SUPABASE_ANON_KEY;
    const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anon || !service) throw new EcoError(503, "eco_unavailable", "המסמך אינו זמין כרגע.");
    const caller = createClient(url, anon, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await caller.auth.getUser();
    if (userError || !userData.user?.email) {
      res.status(401).json({ error: "יש להתחבר מחדש.", code: "unauthorized" });
      return;
    }
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const tokenHash = hashDeliveryToken(token);
    const delivery = await findOrganizationEcologicalDeliveryByTokenHash(tokenHash);
    if (!delivery) {
      res.status(404).json({ error: "המסמך אינו זמין.", code: "eco_not_found" });
      return;
    }
    const { data: plan, error: planError } = await admin.from("organization_ecological_plans")
      .select("*")
      .eq("id", delivery.plan_id)
      .eq("organization_id", delivery.organization_id)
      .eq("child_id", delivery.child_id)
      .eq("status", "final")
      .maybeSingle();
    if (planError || !plan) {
      res.status(404).json({ error: "המסמך אינו זמין.", code: "eco_not_found" });
      return;
    }
    // Build before consuming: a transient DOCX failure leaves the token retryable.
    const buffer = await buildEcologicalDocx(plan);
    const { data: consumed, error: consumeError } = await admin.rpc("consume_organization_ecological_document_delivery", {
      p_delivery_id: delivery.id,
      p_token_hash: tokenHash,
      p_user_id: userData.user.id,
      p_user_email: userData.user.email,
    });
    if (consumeError) throw consumeError;
    const savedPlan = Array.isArray(consumed) ? consumed[0]?.plan : null;
    if (!savedPlan || savedPlan.id !== plan.id) {
      res.status(404).json({ error: "המסמך אינו זמין.", code: "eco_not_found" });
      return;
    }
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(`תלא-גרסה-${plan.version}.docx`)}`,
    );
    res.send(buffer);
  } catch (error) {
    fail(res, error);
  }
});

export default router;
