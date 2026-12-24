import { randomUUID } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { type SupabaseClient } from "@supabase/supabase-js";
import { getOpenAIFastModel } from "@workspace/integrations-openai-ai-server";
import {
  CreateAdaptiveSessionCycleBody,
  CreateAdaptiveSessionCycleParams,
  CreateAdaptiveSessionCycleResponse,
  DownloadAdaptiveSessionPreparationDocxParams,
  GetAdaptiveSessionCycleParams,
  GetAdaptiveSessionCycleResponse,
  GetStoredAnnualWorkPlanParams,
  GetStoredAnnualWorkPlanResponse,
  PrepareNextAdaptiveSessionStepBody,
  PrepareNextAdaptiveSessionStepParams,
  PrepareNextAdaptiveSessionStepResponse,
  RecordAdaptiveSessionStepBody,
  RecordAdaptiveSessionStepParams,
  RecordAdaptiveSessionStepResponse,
  ResolveAdaptiveSessionStepAdaptationBody,
  ResolveAdaptiveSessionStepAdaptationParams,
  ResolveAdaptiveSessionStepAdaptationResponse,
  UpdateAdaptiveSessionPreparationBody,
  UpdateAdaptiveSessionPreparationParams,
  UpdateAdaptiveSessionPreparationResponse,
  SaveStoredAnnualWorkPlanBody,
  SaveStoredAnnualWorkPlanParams,
  SaveStoredAnnualWorkPlanResponse,
} from "@workspace/api-zod";
import {
  buildWorksheetImageSpec,
  getWorksheetDifficultyForAge,
  getWorksheetGoalTemplateIds,
  getWorksheetProfessionModule,
  resolveWorksheetProfession,
  selectFirstPreferredWorksheetTemplate,
} from "@workspace/stepup-catalog/worksheet-professions";
import { authenticate, ensureCanDocumentChild, isOrganizationProfileComplete } from "./school-clinic";
import {
  buildAdaptiveSessionPreparationPrompts,
  buildStrictJsonSchemaResponseFormat,
  callOpenAIWithRetry,
  getAdaptiveSessionPreparationValidationDiagnostics,
  normalizeAdaptiveSessionPreparationResponse,
  validateAdaptiveSessionPreparationResponse,
} from "./smart-content/engine";
import { collectKnownIdentifiers } from "./smart-content/redaction";
import { loadSessionPreparationGoals } from "../lib/session-preparation-goals";
import { checkSubscriptionAccess } from "../lib/subscription";
import { enforceAiUsageCap } from "../lib/ai-usage-caps";
import { sanitizeAnnualPlanText } from "./annual-work-plans";
import { createSessionPreparationDocx, type StandaloneWorksheetDocxData } from "../lib/visual-worksheet-docx";
import { createAnnualWorkPlanDocx, type AnnualWorkPlan } from "../lib/annual-work-plan-docx";
import { canUseOrganizationGoalForProfession, deriveAdaptiveAdjustment } from "../lib/adaptive-session-rules";
import { hasCompleteWorksheetProfile } from "../lib/worksheet-profile";
import {
  VISUAL_WORKSHEET_CATALOG,
  type SafeVisualWorksheet,
} from "../lib/visual-worksheets";
import {
  WORKSHEET_DAILY_LIMIT,
  WorksheetQuotaExceededError,
  WorksheetQuotaUnavailableError,
  worksheetQuota,
  type WorksheetQuotaReservation,
} from "../lib/worksheet-usage-quota";
import { emitSafeRequestEvent, safeErrorCodeFrom } from "../lib/safe-structured-logging";
import { getAuthenticatedContext, requireAuth } from "../middleware/auth";

const router: IRouter = Router();
router.use("/annual-work-plans", requireAuth);
router.use("/adaptive-session-cycles", requireAuth);

type AdaptiveScope = "private" | "organization";
type ScopeContext = {
  scope: AdaptiveScope;
  childId: string;
  organizationId: string | null;
  userId: string;
  profession: string;
  professionKey: string;
  child: Record<string, any>;
  db: SupabaseClient;
};

function errorCode(error: any): string {
  return String(error?.code || "").toUpperCase();
}

const NEW_SCHEMA_ERROR_CODES = new Set(["42P01", "42703", "PGRST204", "PGRST205"]);

function isNewSchemaUnavailable(error: any): boolean {
  return NEW_SCHEMA_ERROR_CODES.has(errorCode(error));
}

function failSchema(
  req: Request,
  res: Response,
  error: unknown,
  operationStep = "unspecified",
  targetTable = "unspecified",
): void {
  const rawCode = errorCode(error);
  req.log?.warn({
    supabase_error_code: NEW_SCHEMA_ERROR_CODES.has(rawCode) ? rawCode : "UNKNOWN",
    operation_step: operationStep,
    target_table: targetTable,
  }, "Adaptive session schema is unavailable");
  res.status(503).json({
    error: "נדרשת הפעלת סכמת היומן האדפטיבי לפני שניתן לשמור או לטעון את הנתונים.",
    code: "adaptive_session_schema_unavailable",
  });
}

function isRecord(value: unknown): value is Record<string, any> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function mapPlan(row: any) {
  if (!row) return null;
  return {
    id: row.id,
    scope: row.scope,
    organizationId: row.organization_id ?? null,
    childId: row.child_id,
    therapistId: row.therapist_id,
    planJson: isRecord(row.plan_json) ? row.plan_json : {},
    updatedAt: row.updated_at,
  };
}

function mapStep(row: any) {
  return {
    id: row.id,
    stepNumber: Number(row.step_number),
    goalId: row.goal_id ?? null,
    goalTitle: row.goal_title || "",
    goalArea: row.goal_area || "",
    plannedActivity: row.planned_activity || "",
    targetSupportLevel: row.target_support_level,
    difficultyLevel: row.difficulty_level,
    worksheetRecommended: Boolean(row.worksheet_recommended),
    status: row.status,
    linkedPreparationId: row.linked_preparation_id ?? null,
    linkedPrivateSessionId: row.linked_private_session_id ?? null,
    linkedOrganizationSessionId: row.linked_organization_session_id ?? null,
    outcome: row.outcome ?? null,
    actualSupportLevel: row.actual_support_level ?? null,
    suggestedSupportLevel: row.suggested_support_level ?? null,
    suggestedDifficultyLevel: row.suggested_difficulty_level ?? null,
    adaptationSuggestion: row.adaptation_suggestion || "",
    therapistNote: row.therapist_note || "",
    preparationContent: isRecord(row.preparation_content) ? row.preparation_content : {},
  };
}

function mapCycle(row: any, steps: any[]) {
  if (!row) return null;
  return {
    id: row.id,
    scope: row.scope,
    organizationId: row.organization_id ?? null,
    childId: row.child_id,
    therapistId: row.therapist_id,
    profession: row.profession,
    annualWorkPlanId: row.annual_work_plan_id ?? null,
    cycleNumber: Number(row.cycle_number),
    currentStep: Number(row.current_step),
    status: row.status,
    steps: [...steps].sort((a, b) => a.stepNumber - b.stepNumber),
  };
}

async function authorizeScope(
  req: Request,
  res: Response,
  scope: AdaptiveScope,
  childId: string,
): Promise<ScopeContext | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    res.status(401).json({ error: "יש להתחבר כדי לפתוח את יומן המפגשים." });
    return null;
  }

  if (scope === "organization") {
    const organizationAuth = await authenticate(req, res);
    if (!organizationAuth) return null;
    if (req.get("x-organization-id") !== organizationAuth.organizationId) {
      res.status(403).json({ error: "יש לבחור את הארגון המתאים לפני פתיחת התיק." });
      return null;
    }
    const subscription = await checkSubscriptionAccess(organizationAuth.caller, organizationAuth.user.id);
    if (!subscription.allowed) {
      res.status(subscription.status).json(subscription.payload);
      return null;
    }
    if (!organizationAuth.organizationId || !(await ensureCanDocumentChild(organizationAuth, childId))) {
      res.status(403).json({ error: "אין הרשאה לתעד מפגשים בתיק הארגוני הזה." });
      return null;
    }
    const { data: child, error } = await organizationAuth.admin
      .from("school_clinic_children")
      .select("id, organization_id, name, age, active_track")
      .eq("id", childId)
      .eq("organization_id", organizationAuth.organizationId)
      .maybeSingle();
    if (error) {
      if (isNewSchemaUnavailable(error)) {
        failSchema(req, res, error, "load_organization_child", "school_clinic_children");
      }
      else res.status(503).json({ error: "לא ניתן לטעון כרגע את תיק הארגון." });
      return null;
    }
    if (!child) {
      res.status(404).json({ error: "התיק הארגוני אינו זמין." });
      return null;
    }
    const profession = String(organizationAuth.profile.profession || "");
    const professionKey = resolveWorksheetProfession(profession);
    if (!professionKey || !getWorksheetProfessionModule(profession)) {
      res.status(422).json({ error: "יש להגדיר מקצוע נתמך בפרופיל לפני יצירת סבב." });
      return null;
    }
    return {
      scope,
      childId,
      organizationId: organizationAuth.organizationId,
      userId: organizationAuth.user.id,
      profession,
      professionKey,
      child,
      db: organizationAuth.admin,
    };
  }

  const { caller: db, user } = getAuthenticatedContext(req);
  const subscription = await checkSubscriptionAccess(db, user.id);
  if (!subscription.allowed) {
    res.status(subscription.status).json(subscription.payload);
    return null;
  }
  const [{ data: child, error: childError }, { data: profile, error: profileError }] = await Promise.all([
    db.from("children")
      .select("id, therapist_id, name, age, yearly_goals, sensory_status, motor_gross_status, motor_fine_status, social_status, cognitive_status, adl_status")
      .eq("id", childId)
      .eq("therapist_id", user.id)
      .maybeSingle(),
    db.from("profiles").select("profession").eq("id", user.id).maybeSingle(),
  ]);
  if (childError || profileError) {
    res.status(503).json({ error: "לא ניתן לטעון כרגע את התיק." });
    return null;
  }
  if (!child) {
    res.status(404).json({ error: "התיק הפרטי אינו זמין." });
    return null;
  }
  const profession = String(profile?.profession || "");
  const professionKey = resolveWorksheetProfession(profession);
  if (!professionKey || !getWorksheetProfessionModule(profession)) {
    res.status(422).json({ error: "יש להגדיר מקצוע נתמך בפרופיל לפני יצירת סבב." });
    return null;
  }
  return {
    scope,
    childId,
    organizationId: null,
    userId: user.id,
    profession,
    professionKey,
    child,
    db,
  };
}

async function loadGoals(context: ScopeContext): Promise<Array<Record<string, any>>> {
  if (context.scope === "private") {
    const goals = await loadSessionPreparationGoals(
      context.db,
      context.childId,
      context.child,
      context.profession,
    );
    return goals.map((goal: any) => ({
      id: String(goal.id),
      title: String(goal.description || ""),
      category: String(goal.category || ""),
      status: goal.status,
      progress: goal.progress,
    })).filter((goal) => goal.title);
  }

  const { data, error } = await context.db
    .from("school_clinic_goals")
    .select("id, title, category, progress, source_metadata, is_active, owner_therapist_id, created_by")
    .eq("organization_id", context.organizationId)
    .eq("child_id", context.childId)
    .eq("is_active", true);
  if (error) throw error;
  return (data || [])
    .filter((goal: any) => {
      const metadata = isRecord(goal.source_metadata) ? goal.source_metadata : {};
      const declaredProfession = String(metadata.profession || metadata.ownerProfession || "");
      const declaredKey = declaredProfession ? resolveWorksheetProfession(declaredProfession) : null;
      return canUseOrganizationGoalForProfession({
        declaredProfessionKey: declaredKey,
        currentProfessionKey: context.professionKey,
        ownerTherapistId: goal.owner_therapist_id,
        createdBy: goal.created_by,
        currentTherapistId: context.userId,
      });
    })
    .map((goal: any) => ({
      id: String(goal.id),
      title: String(goal.title || ""),
      category: String(goal.category || ""),
      progress: Number(goal.progress || 0),
    }))
    .filter((goal: any) => goal.title);
}

async function loadActivePlan(context: ScopeContext, planId?: string | null) {
  let query = context.db
    .from("annual_work_plans")
    .select("*")
    .eq("scope", context.scope)
    .eq("child_id", context.childId)
    .eq("profession", context.professionKey)
    .eq("is_active", true);
  query = context.organizationId
    ? query.eq("organization_id", context.organizationId)
    : query.is("organization_id", null);
  if (planId) query = query.eq("id", planId);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

function normalizeStoredPlanForDocx(value: unknown, profession: string): AnnualWorkPlan {
  const source = isRecord(value) ? value : {};
  const sourceGoals = Array.isArray(source.goals) ? source.goals : [];
  const goals = sourceGoals.map((entry: any, index: number) => {
    const goal = isRecord(entry) ? entry : {};
    const periods = (Array.isArray(goal.periods) ? goal.periods : []).map((periodEntry: any) => {
      const period = isRecord(periodEntry) ? periodEntry : {};
      const ideas = Array.isArray(period.sessionActivityBank) ? period.sessionActivityBank : [];
      return {
        label: safeText(period.label, 120) || "תקופה",
        objective: safeText(period.objective, 600),
        strategies: Array.isArray(period.strategies) ? period.strategies.map((item: unknown) => safeText(item, 300)).filter(Boolean) : [],
        mediation: Array.isArray(period.mediation) ? period.mediation.map((item: unknown) => safeText(item, 300)).filter(Boolean) : [],
        activities: Array.isArray(period.activities) ? period.activities.map((item: unknown) => safeText(item, 300)).filter(Boolean) : [],
        successIndicators: Array.isArray(period.successIndicators) ? period.successIndicators.map((item: unknown) => safeText(item, 300)).filter(Boolean) : [],
        sessionActivityBank: ideas.filter((idea: any) => isRecord(idea)).map((idea: any) => ({
          channel: safeText(idea.channel, 120),
          activity: safeText(idea.activity, 600),
        })).filter((idea: any) => idea.channel && idea.activity),
      };
    });
    const guidance = isRecord(goal.practicalGuidance) ? goal.practicalGuidance : {};
    return {
      id: safeText(goal.id, 100) || `saved-goal-${index + 1}`,
      description: safeText(goal.description, 500) || "מטרה מאושרת",
      ...(safeText(goal.category, 120) ? { category: safeText(goal.category, 120) } : {}),
      ...(safeText(goal.matchingTemplateTitle, 180) ? { matchingTemplateTitle: safeText(goal.matchingTemplateTitle, 180) } : {}),
      periods,
      practicalGuidance: {
        whatToDo: Array.isArray(guidance.whatToDo) ? guidance.whatToDo.map((item: unknown) => safeText(item, 300)).filter(Boolean) : [],
        whatToAvoid: Array.isArray(guidance.whatToAvoid) ? guidance.whatToAvoid.map((item: unknown) => safeText(item, 300)).filter(Boolean) : [],
        realTimeMediationExample: safeText(guidance.realTimeMediationExample, 600),
        ifTooHard: safeText(guidance.ifTooHard, 400),
        ifTooEasy: safeText(guidance.ifTooEasy, 400),
        recommendedMaterials: Array.isArray(guidance.recommendedMaterials) ? guidance.recommendedMaterials.map((item: unknown) => safeText(item, 200)).filter(Boolean) : [],
      },
    };
  });
  const sessionBreakdown = (Array.isArray(source.sessionBreakdown) ? source.sessionBreakdown : []).map((entry: any) => {
    const period = isRecord(entry) ? entry : {};
    const allocations = (Array.isArray(period.goalAllocations) ? period.goalAllocations : [])
      .filter((item: any) => isRecord(item))
      .map((item: any) => ({
        goalId: safeText(item.goalId, 100),
        description: safeText(item.description, 500),
        ...(typeof item.sessionCount === "number" ? { sessionCount: item.sessionCount } : {}),
      }))
      .filter((item: any) => item.description);
    const blocks = (Array.isArray(period.blocks) ? period.blocks : [])
      .filter((item: any) => isRecord(item))
      .map((item: any) => ({
        label: safeText(item.label, 120) || "שלב",
        ...(typeof item.sessionStart === "number" ? { sessionStart: item.sessionStart } : {}),
        ...(typeof item.sessionEnd === "number" ? { sessionEnd: item.sessionEnd } : {}),
        ...(typeof item.sessionEstimate === "number" ? { sessionEstimate: item.sessionEstimate } : {}),
        guidance: safeText(item.guidance, 500),
        allocationMode: safeText(item.allocationMode, 150),
        goalAllocations: Array.isArray(item.goalAllocations) ? item.goalAllocations.filter((allocation: any) => isRecord(allocation)).map((allocation: any) => ({
          goalId: safeText(allocation.goalId, 100),
          description: safeText(allocation.description, 500),
          ...(typeof allocation.sessionCount === "number" ? { sessionCount: allocation.sessionCount } : {}),
        })).filter((allocation: any) => allocation.description) : [],
      }));
    return {
      label: safeText(period.label, 120) || "תקופה",
      ...(typeof period.sessionStart === "number" ? { sessionStart: period.sessionStart } : {}),
      ...(typeof period.sessionEnd === "number" ? { sessionEnd: period.sessionEnd } : {}),
      ...(typeof period.sessionEstimate === "number" ? { sessionEstimate: period.sessionEstimate } : {}),
      goalAllocations: allocations,
      blocks,
    };
  });
  const safeList = (items: unknown) =>
    Array.isArray(items) ? items.map((item) => safeText(item, 500)).filter(Boolean) : [];
  const activities = Array.isArray(source.sessionActivities) ? source.sessionActivities
    .filter((item: any) => isRecord(item))
    .map((item: any) => ({
      sessionNumber: typeof item.sessionNumber === "number" ? item.sessionNumber : 0,
      periodLabel: safeText(item.periodLabel, 120),
      goalId: safeText(item.goalId, 100),
      goalDescription: safeText(item.goalDescription, 500),
      channel: safeText(item.channel, 120),
      activity: safeText(item.activity, 600),
    }))
    .filter((item: any) => item.activity)
    : undefined;
  return {
    profession: safeText(source.profession, 120) || profession,
    ageBand: safeText(source.ageBand, 120) || "לא צוין",
    supportSummary: safeList(source.supportSummary),
    ...(typeof source.estimatedSessions === "number" ? { estimatedSessions: source.estimatedSessions } : {}),
    sessionBreakdown,
    overview: safeText(source.overview, 1200) || "טיוטת בסיס הכוללת מטרות מאושרות מהתיק.",
    principles: safeList(source.principles),
    goals,
    parentRecommendations: safeList(source.parentRecommendations),
    classroomActivities: safeList(source.classroomActivities),
    ...(activities ? { sessionActivities: activities } : {}),
  };
}

async function loadCycle(context: ScopeContext) {
  let query = context.db
    .from("adaptive_session_cycles")
    .select("*")
    .eq("scope", context.scope)
    .eq("child_id", context.childId)
    .eq("profession", context.professionKey)
    .eq("status", "active");
  query = context.organizationId
    ? query.eq("organization_id", context.organizationId)
    : query.is("organization_id", null);
  const { data: cycle, error } = await query.maybeSingle();
  if (error) throw error;
  if (!cycle) return null;
  const { data: steps, error: stepsError } = await context.db
    .from("adaptive_session_steps")
    .select("*")
    .eq("cycle_id", cycle.id)
    .order("step_number", { ascending: true });
  if (stepsError) throw stepsError;
  return mapCycle(cycle, (steps || []).map(mapStep));
}

function stepActivityFromPlan(plan: any, stepNumber: number, goal: Record<string, any>): string {
  const activities = Array.isArray(plan?.sessionActivities) ? plan.sessionActivities : [];
  const matching = activities.find((item: any) =>
    Number(item?.sessionNumber) === stepNumber
    && (!item?.goalDescription || String(item.goalDescription).trim() === goal.title),
  ) || activities.find((item: any) => Number(item?.sessionNumber) === stepNumber);
  return typeof matching?.activity === "string" ? matching.activity.trim().slice(0, 300) : "";
}

function supportAndDifficulty(goal: Record<string, any>) {
  const progress = Number(goal.progress ?? 0);
  const status = String(goal.status || "");
  if (status === "achieved" || progress >= 80) {
    return { support: "independent", difficulty: "challenge" };
  }
  if (status === "in_progress" || progress >= 35) {
    return { support: "partial", difficulty: "standard" };
  }
  return { support: "full", difficulty: "foundation" };
}

async function getPlanResponse(context: ScopeContext, plan?: any) {
  const cycle = await loadCycle(context);
  return { cycle, annualPlan: mapPlan(plan ?? await loadActivePlan(context)) };
}

async function loadRecentSessionContext(context: ScopeContext): Promise<Record<string, unknown> | null> {
  // The private sessions schema lacks therapist_id/goal_areas; callerClient/RLS and child_id scope access.
  const query = context.scope === "private"
    ? context.db.from("sessions")
      .select("observations")
      .eq("child_id", context.childId)
      .order("date", { ascending: false })
      .limit(1)
    : context.db.from("school_clinic_sessions")
      .select("note, form_data")
      .eq("organization_id", context.organizationId)
      .eq("child_id", context.childId)
      .eq("therapist_id", context.userId)
      .order("session_date", { ascending: false })
      .limit(1);
  const { data, error } = await query;
  if (error) throw error;
  const latest: any = data?.[0];
  if (!latest) return null;
  const sessionText = context.scope === "private" ? String(latest.observations || "") : "";
  const formData = isRecord(latest.form_data) ? latest.form_data : {};
  const facts: Record<string, unknown> = {};
  const outcome = context.scope === "private"
    ? /נדרש(?:ת)?\s+תרגול\s+נוסף/u.test(sessionText) ? "needs_more_practice"
      : /המטרה\s+הושגה|תוצאה:\s*הושג/u.test(sessionText) ? "achieved"
        : /נראתה\s+התקדמות|תוצאה:\s*בתהליך/u.test(sessionText) ? "in_progress"
          : null
    : ["achieved", "in_progress", "needs_more_practice"].includes(String(formData.outcome))
      ? String(formData.outcome)
      : null;
  const support = context.scope === "private"
    ? /תיווך\s+מלא/u.test(sessionText) ? "full"
      : /תיווך\s+חלקי/u.test(sessionText) ? "partial"
        : /עבודה\s+עצמאית/u.test(sessionText) ? "independent"
          : null
    : ["full", "partial", "independent"].includes(String(formData.actual_support_level))
      ? String(formData.actual_support_level)
      : null;
  if (outcome) facts.outcome = outcome;
  if (support) {
    facts.actualSupportLevel = support;
  }
  return Object.keys(facts).length ? facts : null;
}

function dateOnly(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  if (Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))) return "";
  return new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value ? value : "";
}

function safeText(value: unknown, maxLength = 700): string {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength)
    : "";
}

async function saveAnnualPlanRow(context: ScopeContext, planJson: Record<string, any>) {
  const updatedAt = new Date().toISOString();
  const { data: inserted, error: insertError } = await context.db
    .from("annual_work_plans")
    .insert({
      scope: context.scope,
      organization_id: context.organizationId,
      child_id: context.childId,
      therapist_id: context.userId,
      profession: context.professionKey,
      plan_json: planJson,
      is_active: true,
      updated_at: updatedAt,
    })
    .select("*")
    .single();
  if (insertError) throw insertError;
  return inserted;
}

router.get("/annual-work-plans/:scope/:childId", async (req, res): Promise<void> => {
  const parsed = GetStoredAnnualWorkPlanParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "פרטי התיק אינם תקינים." });
    return;
  }
  try {
    const context = await authorizeScope(req, res, parsed.data.scope, parsed.data.childId);
    if (!context) return;
    const plan = await loadActivePlan(context);
    const response = GetStoredAnnualWorkPlanResponse.parse({ plan: mapPlan(plan) });
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.json(response);
    emitSafeRequestEvent(req, "annual_plan.opened", {
      stage: "load",
      statusCode: 200,
    });
  } catch (error: any) {
    if (isNewSchemaUnavailable(error)) {
      failSchema(req, res, error, "load_annual_work_plan", "annual_work_plans");
      return;
    }
    req.log?.error({
      code: "adaptive_annual_plan_load_failed",
      databaseCode: errorCode(error),
      errorType: String(error?.name || "Error"),
    }, "Stored annual plan could not be loaded");
    res.status(503).json({ error: "לא ניתן לטעון כרגע את התוכנית השנתית." });
  }
});

router.get("/annual-work-plans/:scope/:childId/docx", async (req, res): Promise<void> => {
  const parsed = GetStoredAnnualWorkPlanParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "פרטי התיק אינם תקינים." });
    return;
  }
  try {
    const context = await authorizeScope(req, res, parsed.data.scope, parsed.data.childId);
    if (!context) return;
    const stored = await loadActivePlan(context);
    if (!stored) {
      res.status(404).json({ error: "לא נשמרה עדיין תוכנית שנתית בתיק הזה." });
      return;
    }
    const document = await createAnnualWorkPlanDocx(
      normalizeStoredPlanForDocx(stored.plan_json, context.profession),
    );
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    res.setHeader("Content-Disposition", 'attachment; filename="annual-work-plan.docx"');
    res.status(200).send(document);
  } catch (error: any) {
    if (isNewSchemaUnavailable(error)) {
      failSchema(req, res, error, "export_annual_work_plan", "annual_work_plans");
      return;
    }
    req.log?.error({ code: "annual_work_plan_docx_export_failed", databaseCode: errorCode(error) }, "Annual plan export failed");
    res.status(503).json({ error: "לא ניתן להפיק כרגע את קובץ התוכנית." });
  }
});

router.put("/annual-work-plans/:scope/:childId", async (req, res): Promise<void> => {
  const params = SaveStoredAnnualWorkPlanParams.safeParse(req.params);
  const body = SaveStoredAnnualWorkPlanBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "פרטי התוכנית אינם תקינים." });
    return;
  }
  const jsonSize = JSON.stringify(body.data.planJson).length;
  if (jsonSize > 500_000) {
    res.status(413).json({ error: "התוכנית גדולה מדי לשמירה." });
    return;
  }
  try {
    const context = await authorizeScope(req, res, params.data.scope, params.data.childId);
    if (!context) return;
    const existing = await loadActivePlan(context);
    if (existing) {
      res.status(409).json({
        error: "כבר קיימת תוכנית שנתית פעילה לתיק זה. התאמות לאמצע שנה מתבצעות דרך רצף המפגשים המסתגל ולא באמצעות הפקת תוכנית חדשה.",
      });
      return;
    }
    const saved = await saveAnnualPlanRow(context, body.data.planJson);
    const response = SaveStoredAnnualWorkPlanResponse.parse({ plan: mapPlan(saved) });
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.json(response);
    emitSafeRequestEvent(req, "annual_plan.save_succeeded", {
      stage: "persistence",
      statusCode: 200,
    });
  } catch (error: any) {
    if (isNewSchemaUnavailable(error)) {
      emitSafeRequestEvent(req, "annual_plan.save_failed", {
        stage: "persistence",
        statusCode: 503,
        errorCode: "annual_work_plan_schema_unavailable",
      });
      failSchema(req, res, error, "save_annual_work_plan", "annual_work_plans");
      return;
    }
    if (errorCode(error) === "23505") {
      emitSafeRequestEvent(req, "annual_plan.save_failed", {
        stage: "persistence",
        statusCode: 409,
        errorCode: "23505",
      });
      res.status(409).json({
        error: "כבר קיימת תוכנית שנתית פעילה לתיק זה. התאמות לאמצע שנה מתבצעות דרך רצף המפגשים המסתגל ולא באמצעות הפקת תוכנית חדשה.",
      });
      return;
    }
    emitSafeRequestEvent(req, "annual_plan.save_failed", {
      stage: "persistence",
      statusCode: 503,
      errorCode: safeErrorCodeFrom(error, "adaptive_annual_plan_save_failed"),
    });
    res.status(503).json({ error: "לא ניתן לשמור כרגע את התוכנית השנתית." });
  }
});

router.get("/adaptive-session-cycles/:scope/:childId", async (req, res): Promise<void> => {
  const parsed = GetAdaptiveSessionCycleParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "פרטי התיק אינם תקינים." });
    return;
  }
  try {
    const context = await authorizeScope(req, res, parsed.data.scope, parsed.data.childId);
    if (!context) return;
    const response = GetAdaptiveSessionCycleResponse.parse(await getPlanResponse(context));
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.json(response);
  } catch (error: any) {
    if (isNewSchemaUnavailable(error)) {
      failSchema(req, res, error, "load_adaptive_cycle", "unspecified");
      return;
    }
    req.log?.error({ code: "adaptive_cycle_load_failed" }, "Adaptive cycle could not be loaded");
    res.status(503).json({ error: "לא ניתן לטעון כרגע את סבב המפגשים." });
  }
});

router.post("/adaptive-session-cycles/:scope/:childId", async (req, res, next): Promise<void> => {
  // This two-segment route is registered before /:cycleId/prepare-next.
  // A preparation URL otherwise matches here first and is misread as an
  // invalid scope/child pair, producing the misleading 400 response.
  if (req.params.childId === "prepare-next") {
    next();
    return;
  }
  const params = CreateAdaptiveSessionCycleParams.safeParse(req.params);
  const body = CreateAdaptiveSessionCycleBody.safeParse(req.body ?? {});
  if (!params.success || !body.success) {
    res.status(400).json({ error: "פרטי הסבב אינם תקינים." });
    return;
  }
  try {
    const context = await authorizeScope(req, res, params.data.scope, params.data.childId);
    if (!context) return;
    const existing = await loadCycle(context);
    if (existing) {
      res.status(200).json(CreateAdaptiveSessionCycleResponse.parse({
        cycle: existing,
        annualPlan: mapPlan(await loadActivePlan(context)),
      }));
      return;
    }
    const plan = await loadActivePlan(context, body.data.annualWorkPlanId);
    if (body.data.annualWorkPlanId && !plan) {
      res.status(404).json({ error: "התוכנית השנתית אינה זמינה בתיק הזה." });
      return;
    }
    const goals = await loadGoals(context);
    const planGoals = Array.isArray(plan?.plan_json?.goals) ? plan.plan_json.goals : [];
    const sourceGoals = goals.length
      ? goals
      : planGoals.map((goal: any, index: number) => ({
          id: typeof goal.id === "string" ? goal.id : `annual-goal-${index + 1}`,
          title: safeText(goal.description, 500),
          category: safeText(goal.category, 120),
          progress: 0,
        })).filter((goal: any) => goal.title);
    if (!sourceGoals.length) {
      res.status(404).json({ error: "לא נמצאו מטרות פעילות או תוכנית שממנה ניתן לבנות את הסבב." });
      return;
    }
    const professionModule = getWorksheetProfessionModule(context.profession);
    const cycleId = randomUUID();
    let priorCyclesQuery = context.db
      .from("adaptive_session_cycles")
      .select("cycle_number")
      .eq("scope", context.scope)
      .eq("child_id", context.childId)
      .eq("profession", context.professionKey);
    priorCyclesQuery = context.organizationId
      ? priorCyclesQuery.eq("organization_id", context.organizationId)
      : priorCyclesQuery.is("organization_id", null);
    const { data: priorCycles, error: priorError } = await priorCyclesQuery
      .order("cycle_number", { ascending: false })
      .limit(1);
    if (priorError) throw priorError;
    const nextCycleNumber = Number(priorCycles?.[0]?.cycle_number || 0) + 1;
    const { data: cycle, error: cycleError } = await context.db
      .from("adaptive_session_cycles")
      .insert({
        id: cycleId,
        scope: context.scope,
        organization_id: context.organizationId,
        child_id: context.childId,
        therapist_id: context.userId,
        profession: context.professionKey,
        annual_work_plan_id: plan?.id || null,
        cycle_number: nextCycleNumber,
        current_step: 1,
        status: "active",
      })
      .select("*")
      .single();
    if (cycleError) {
      if (errorCode(cycleError) === "23505") {
        const current = await loadCycle(context);
        if (current) {
          res.status(200).json(CreateAdaptiveSessionCycleResponse.parse({
            cycle: current,
            annualPlan: mapPlan(plan),
          }));
          return;
        }
      }
      throw cycleError;
    }
    const steps = Array.from({ length: 4 }, (_, index) => {
      const stepNumber = index + 1;
      const goal = sourceGoals[index % sourceGoals.length];
      const levels = supportAndDifficulty(goal);
      return {
        id: randomUUID(),
        cycle_id: cycle.id,
        step_number: stepNumber,
        goal_id: goal.id,
        goal_title: safeText(goal.title, 500),
        goal_area: safeText(goal.category, 120),
        planned_activity: stepActivityFromPlan(plan?.plan_json, stepNumber, goal),
        target_support_level: levels.support,
        difficulty_level: levels.difficulty,
        worksheet_recommended: Boolean(professionModule?.templateIds?.length),
        status: "planned",
      };
    });
    const { data: insertedSteps, error: stepsError } = await context.db
      .from("adaptive_session_steps")
      .insert(steps)
      .select("*");
    if (stepsError) {
      await context.db.from("adaptive_session_cycles").update({
        status: "archived",
        updated_at: new Date().toISOString(),
      }).eq("id", cycle.id);
      throw stepsError;
    }
    const response = CreateAdaptiveSessionCycleResponse.parse({
      cycle: mapCycle(cycle, (insertedSteps || []).map(mapStep)),
      annualPlan: mapPlan(plan),
    });
    res.status(201).json(response);
  } catch (error: any) {
    if (isNewSchemaUnavailable(error)) {
      failSchema(req, res, error, "create_adaptive_cycle", "unspecified");
      return;
    }
    req.log?.error({ code: "adaptive_cycle_create_failed" }, "Adaptive cycle could not be created");
    res.status(503).json({ error: "לא ניתן ליצור כרגע את סבב המפגשים." });
  }
});

router.post("/adaptive-session-cycles/:cycleId/prepare-next", async (req, res): Promise<void> => {
  const params = PrepareNextAdaptiveSessionStepParams.safeParse(req.params);
  const body = PrepareNextAdaptiveSessionStepBody.safeParse(req.body);
  if (!params.success || !body.success || !dateOnly(body.success ? body.data.sessionDate : "")) {
    res.status(400).json({ error: "תאריך ההכנה או מזהי הסבב אינם תקינים." });
    return;
  }
  let failureStage = "authorization";
  let failureTargetTable = "adaptive_session_cycles";
  try {
    const probe = await resolveCycleAuthorization(req, res, params.data.cycleId);
    if (!probe) return;
    const { context, cycle } = probe;
    failureStage = "step_lookup";
    failureTargetTable = "adaptive_session_steps";
    const sessionDate = dateOnly(body.data.sessionDate);
    const { data: step, error: stepError } = await context.db
      .from("adaptive_session_steps")
      .select("*")
      .eq("cycle_id", cycle.id)
      .eq("id", body.data.stepId)
      .maybeSingle();
    if (stepError) throw stepError;
    if (!step || Number(step.step_number) !== Number(cycle.current_step)) {
      res.status(404).json({ error: "השלב אינו השלב הבא בסבב." });
      return;
    }
    if (step.status === "completed") {
      res.status(409).json({ error: "השלב הזה כבר תועד כמפגש שהושלם." });
      return;
    }

    const savedPreparationDate = isRecord(step.preparation_content)
      ? step.preparation_content.sessionDate
      : null;
    const savedPreparationContent = isRecord(step.preparation_content)
      ? normalizeAdaptiveSessionPreparationResponse(step.preparation_content)
      : null;
    const hasCurrentSavedPreparation =
      !body.data.forceRegenerate
      && step.status === "prepared"
      && savedPreparationDate === sessionDate
      && validateAdaptiveSessionPreparationResponse(savedPreparationContent);
    if (hasCurrentSavedPreparation) {
      if (context.scope === "organization") {
        res.json(PrepareNextAdaptiveSessionStepResponse.parse({
          step: mapStep(step),
          preparationContent: savedPreparationContent,
        }));
        return;
      }
      if (step.linked_preparation_id) {
        failureStage = "saved_preparation_lookup";
        failureTargetTable = "session_preparations";
        const { data: savedRow, error: savedRowError } = await context.db
          .from("session_preparations")
          .select("id, session_date, status")
          .eq("id", step.linked_preparation_id)
          .eq("child_id", context.childId)
          .eq("therapist_id", context.userId)
          .maybeSingle();
        if (savedRowError) throw savedRowError;
        if (
          savedRow?.id
          && savedRow.session_date === sessionDate
          && savedRow.status === "ready"
        ) {
          res.json(PrepareNextAdaptiveSessionStepResponse.parse({
            step: mapStep(step),
            preparationContent: savedPreparationContent,
          }));
          return;
        }
      }
    }

    const goalText = safeText(step.goal_title, 400);
    const activity = safeText(step.planned_activity, 300);
    const supportDescription = step.target_support_level === "full"
      ? "תיווך מלא, מודלינג והנחיות קצרות"
      : step.target_support_level === "independent"
        ? "הזדמנות לעצמאות עם תמיכה רק לפי הצורך"
        : "תיווך חלקי ורמזים מדורגים";
    const childNameForRedaction = String(context.child.name || "");
    const knownIdentifiers = collectKnownIdentifiers(context.child);
    const cleanPromptValue = (value: unknown, limit = 250) =>
      sanitizeAnnualPlanText(value, childNameForRedaction, knownIdentifiers, limit);
    let annualPlanContext: Record<string, unknown> = {};
    failureStage = "annual_plan_context";
    failureTargetTable = "annual_work_plans";
    if (cycle.annual_work_plan_id) {
      let planQuery = context.db
        .from("annual_work_plans")
        .select("plan_json")
        .eq("id", cycle.annual_work_plan_id)
        .eq("scope", context.scope)
        .eq("child_id", context.childId)
        .eq("profession", context.professionKey);
      planQuery = context.organizationId
        ? planQuery.eq("organization_id", context.organizationId)
        : planQuery.is("organization_id", null);
      const { data: storedPlan, error: storedPlanError } = await planQuery.maybeSingle();
      if (storedPlanError) throw storedPlanError;
      const annualPlan = isRecord(storedPlan?.plan_json) ? storedPlan.plan_json : {};
      const matchingGoal = (Array.isArray(annualPlan.goals) ? annualPlan.goals : [])
        .find((goal: any) =>
          (step.goal_id && String(goal?.id || "") === String(step.goal_id))
          || safeText(goal?.description, 500) === safeText(step.goal_title, 500),
        );
      const periods = Array.isArray(matchingGoal?.periods) ? matchingGoal.periods : [];
      const periodIndex = Math.min(
        Math.max(0, periods.length - 1),
        Math.floor(((Number(step.step_number) - 1) * periods.length) / 4),
      );
      const matchingPeriod = periods[periodIndex] || periods[0] || null;
      const guidance = isRecord(matchingGoal?.practicalGuidance) ? matchingGoal.practicalGuidance : {};
      annualPlanContext = {
        overview: cleanPromptValue(annualPlan.overview, 350),
        periodLabel: cleanPromptValue(matchingPeriod?.label, 100),
        supportLevel: cleanPromptValue(matchingPeriod?.supportLevel, 30),
        objective: cleanPromptValue(matchingPeriod?.objective, 250),
        strategies: Array.isArray(matchingPeriod?.strategies)
          ? matchingPeriod.strategies.slice(0, 3).map((value: unknown) => cleanPromptValue(value, 160)).filter(Boolean)
          : [],
        mediation: Array.isArray(matchingPeriod?.mediation)
          ? matchingPeriod.mediation.slice(0, 3).map((value: unknown) => cleanPromptValue(value, 160)).filter(Boolean)
          : [],
        plannedActivities: Array.isArray(matchingPeriod?.activities)
          ? matchingPeriod.activities.slice(0, 3).map((value: unknown) => cleanPromptValue(value, 160)).filter(Boolean)
          : [],
        adaptations: {
          realTimeMediationExample: cleanPromptValue(guidance.realTimeMediationExample, 200),
          whatToDo: Array.isArray(guidance.whatToDo)
            ? guidance.whatToDo.slice(0, 3).map((value: unknown) => cleanPromptValue(value, 140)).filter(Boolean)
            : [],
          ifTooHard: cleanPromptValue(guidance.ifTooHard, 160),
          ifTooEasy: cleanPromptValue(guidance.ifTooEasy, 160),
          recommendedMaterials: Array.isArray(guidance.recommendedMaterials)
            ? guidance.recommendedMaterials.slice(0, 4).map((value: unknown) => cleanPromptValue(value, 100)).filter(Boolean)
            : [],
        },
      };
    }
    failureStage = "session_context";
    failureTargetTable = context.scope === "private" ? "sessions" : "school_clinic_sessions";
    const recentSessionContext = await loadRecentSessionContext(context);
    let previousStepDocumentation: Record<string, unknown> | null = null;
    if (Number(step.step_number) > 1) {
      failureStage = "previous_step_lookup";
      failureTargetTable = "adaptive_session_steps";
      let previousStepQuery = context.db.from("adaptive_session_steps")
        .select("outcome, actual_support_level, therapist_note, step_number")
        .eq("cycle_id", cycle.id)
        .lt("step_number", Number(step.step_number))
        .order("step_number", { ascending: false })
        .limit(1);
      const { data: priorRows, error: priorStepError } = await previousStepQuery;
      if (priorStepError) throw priorStepError;
      const priorStep = Array.isArray(priorRows) ? priorRows[0] : null;
      if (priorStep) {
        previousStepDocumentation = {
          stepNumber: Number(priorStep.step_number) || null,
          outcome: ["achieved", "in_progress", "needs_more_practice"].includes(String(priorStep.outcome))
            ? String(priorStep.outcome)
            : null,
          actualSupportLevel: ["full", "partial", "independent"].includes(String(priorStep.actual_support_level))
            ? String(priorStep.actual_support_level)
            : null,
          therapistNote: cleanPromptValue(priorStep.therapist_note, 300),
        };
      }
    }
    const promptData: Record<string, unknown> = {
      profession: safeText(context.profession, 120),
      age: Number(context.child.age) || null,
      goal: cleanPromptValue(goalText, 350),
      area: cleanPromptValue(safeText(step.goal_area, 100), 100),
      activity: cleanPromptValue(activity, 250),
      annualPlanContext,
      previousSessionContext: recentSessionContext,
      previousStepDocumentation,
      difficulty: String(step.difficulty_level),
      targetSupportLevel: String(step.target_support_level),
      support: supportDescription,
      previousOutcome: previousStepDocumentation
        ? {
            outcome: previousStepDocumentation.outcome,
            actualSupportLevel: previousStepDocumentation.actualSupportLevel,
          }
        : null,
    };
    const worksheetProfessionModule = getWorksheetProfessionModule(context.professionKey);
    const age = Number(context.child.age);
    const goalTemplateIds = getWorksheetGoalTemplateIds(context.professionKey, {
      description: goalText,
      category: step.goal_area,
    });
    const plannedActivityText = safeText(step.planned_activity, 500).toLocaleLowerCase("he");
    const activitySpecificTemplateIds = /מעקב|עקיבה|עוקב|קו/.test(plannedActivityText)
      ? goalTemplateIds.filter((templateId) => templateId === "tracing-curves" || templateId === "tracing-paths")
      : /גזיר|מיון|צור/.test(plannedActivityText)
        ? goalTemplateIds.filter((templateId) => templateId === "cut-paste-shapes")
        : /צביע|צבע/.test(plannedActivityText)
          ? goalTemplateIds.filter((templateId) => templateId === "coloring-garden")
          : [];
    const ageMatchedTemplateIds = Number.isFinite(age) && age > 0
      ? (worksheetProfessionModule?.templateIds || []).filter((templateId) => {
          const template = VISUAL_WORKSHEET_CATALOG[
            templateId as keyof typeof VISUAL_WORKSHEET_CATALOG
          ];
          const range = template?.ageRange.match(/^(\d+(?:\.\d+)?)[–-](\d+(?:\.\d+)?)$/);
          return Boolean(range && age >= Number(range[1]) && age <= Number(range[2]));
        })
      : [];
    const selectedWorksheetTemplateId = step.worksheet_recommended
      ? selectFirstPreferredWorksheetTemplate(
      activitySpecificTemplateIds.length > 0 ? activitySpecificTemplateIds : goalTemplateIds,
      ageMatchedTemplateIds,
      )
      : undefined;
    const selectedWorksheet = selectedWorksheetTemplateId
      ? VISUAL_WORKSHEET_CATALOG[
          selectedWorksheetTemplateId as keyof typeof VISUAL_WORKSHEET_CATALOG
        ]
      : null;
    promptData.worksheet = selectedWorksheet
      ? {
          title: selectedWorksheet.title,
          instructions: selectedWorksheet.instructions,
          skill: selectedWorksheet.skill,
          ageRange: selectedWorksheet.ageRange,
        }
      : null;
    promptData.worksheetRecommended = Boolean(step.worksheet_recommended);
    failureStage = "ai_generation";
    failureTargetTable = "none";
    if (!(await enforceAiUsageCap(context.userId, res))) return;
    const preparationPrompts = buildAdaptiveSessionPreparationPrompts(promptData);
    const rawAiResult = await callOpenAIWithRetry(
      preparationPrompts.systemPrompt,
      preparationPrompts.userPrompt,
      {
        model: getOpenAIFastModel(),
        temperature: 0.2,
        maxTokens: 1600,
        responseFormat: buildStrictJsonSchemaResponseFormat("adaptive_session_preparation"),
      },
      "adaptive_session_preparation",
      { patientName: childNameForRedaction, extraValues: knownIdentifiers },
      {
        maxAttempts: 3,
        suppressClinicalContentLogs: true,
        validateDomainOutput: (parsed) =>
          validateAdaptiveSessionPreparationResponse(
            normalizeAdaptiveSessionPreparationResponse(parsed),
          )
            ? { valid: true }
            : {
                valid: false,
                reasonCode: "adaptive_session_preparation_invalid",
                technicalRepairInstruction: "Return valid opening, core, closing, and materials fields.",
              },
        usageContext: {
          therapistId: context.userId,
          childId: context.childId,
          taskType: "adaptive_session_preparation",
        },
        onAdaptiveValidationFailure: (diagnostics) => {
          req.log?.warn(
            { code: "adaptive_preparation_validation_failed", ...diagnostics },
            "Adaptive preparation response failed structural validation",
          );
        },
      },
    );
    const aiResult = normalizeAdaptiveSessionPreparationResponse(rawAiResult);
    if (!validateAdaptiveSessionPreparationResponse(aiResult)) {
      req.log?.warn(
        {
          code: "adaptive_preparation_invalid_output",
          ...getAdaptiveSessionPreparationValidationDiagnostics(rawAiResult),
        },
        "Adaptive preparation output was rejected",
      );
      res.status(503).json({ error: "לא התקבלה הכנה מלאה ותקינה. לא נשמר שינוי; אפשר לנסות שוב." });
      return;
    }
    const childName = String(context.child.name || "");
    const identifiers = collectKnownIdentifiers(context.child);
    const preparationContent = {
      opening: sanitizeAnnualPlanText(aiResult?.opening, childName, identifiers, 500),
      core: sanitizeAnnualPlanText(aiResult?.core, childName, identifiers, 1000),
      closing: sanitizeAnnualPlanText(aiResult?.closing, childName, identifiers, 500),
      materials: Array.isArray(aiResult?.materials)
        ? aiResult.materials.slice(0, 10)
          .map((item: unknown) => sanitizeAnnualPlanText(item, childName, identifiers, 120))
          .filter(Boolean)
        : [],
      supportDescription,
      worksheetRecommended: Boolean(step.worksheet_recommended),
      sessionDate,
    };
    if (!preparationContent.opening || !preparationContent.core || !preparationContent.closing) {
      req.log?.warn(
        {
          code: "adaptive_preparation_invalid_output",
          ...getAdaptiveSessionPreparationValidationDiagnostics(preparationContent),
        },
        "Adaptive preparation output was rejected",
      );
      res.status(503).json({ error: "לא התקבלה הכנה מלאה ותקינה. לא נשמר שינוי; אפשר לנסות שוב." });
      return;
    }

    failureStage = "persist_preparation";
    let preparationId: string | null = null;
    if (context.scope === "private") {
      failureStage = "insert_session_preparation";
      failureTargetTable = "session_preparations";
      preparationId = randomUUID();
      const { error: preparationError } = await context.db.from("session_preparations").insert({
        id: preparationId,
        therapist_id: context.userId,
        child_id: context.childId,
        session_id: null,
        session_date: sessionDate,
        status: "ready",
        therapist_instruction: "",
        therapist_plan: {
          focus: goalText,
          session_structure: [
            preparationContent.opening,
            preparationContent.core,
            preparationContent.closing,
          ],
          therapist_notes: supportDescription,
        },
        activities: [{
          name: activity || goalText,
          rationale: "נבחרה מתוך השלב הפעיל בסבב האדפטיבי.",
          steps: [preparationContent.opening, preparationContent.core, preparationContent.closing],
          materials: preparationContent.materials,
          scaffolding: { targetSupportLevel: step.target_support_level },
          goal_links: step.goal_id ? [step.goal_id] : [],
        }],
        materials: preparationContent.materials,
        goal_links: step.goal_id ? [{ id: step.goal_id, description: goalText }] : [],
        worksheet: {
          title: `הכנה למפגש ${step.step_number}`,
          instructions: preparationContent.core,
          prompts: [preparationContent.opening, preparationContent.closing],
          visual: null,
        },
        generation_metadata: {
          source: "adaptive_session_cycle",
          cycle_id: cycle.id,
          step_number: Number(step.step_number),
          generated_at: new Date().toISOString(),
        },
      });
      if (preparationError) throw preparationError;
    }
    failureStage = "update_adaptive_step";
    failureTargetTable = "adaptive_session_steps";
    const { data: updatedStep, error: updateError } = await context.db
      .from("adaptive_session_steps")
      .update({
        status: "prepared",
        linked_preparation_id: preparationId,
        preparation_content: preparationContent,
        updated_at: new Date().toISOString(),
      })
      .eq("id", step.id)
      .eq("cycle_id", cycle.id)
      .select("*")
      .single();
    if (updateError) throw updateError;
    const response = PrepareNextAdaptiveSessionStepResponse.parse({
      step: mapStep(updatedStep),
      preparationContent,
    });
    res.json(response);
  } catch (error: any) {
    if (isNewSchemaUnavailable(error)) {
      failSchema(req, res, error, failureStage, failureTargetTable);
      return;
    }
    req.log?.error(
      {
        code: "adaptive_preparation_failed",
        failureStage,
        errorType: typeof error?.name === "string" ? error.name.slice(0, 60) : "unknown",
      },
      "Adaptive session preparation failed",
    );
    res.status(503).json({ error: "לא ניתן להכין כרגע את המפגש. אפשר לנסות שוב." });
  }
});

async function resolveCycleAuthorization(req: Request, res: Response, cycleId: string) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    res.status(401).json({ error: "יש להתחבר כדי לפתוח את יומן המפגשים." });
    return null;
  }
  const { caller, user } = getAuthenticatedContext(req);
  const { data: row, error } = await caller
    .from("adaptive_session_cycles")
    .select("id, scope, organization_id, child_id, current_step, profession, annual_work_plan_id")
    .eq("id", cycleId)
    .maybeSingle();
  if (error) {
    if (isNewSchemaUnavailable(error)) {
      failSchema(req, res, error, "load_cycle_authorization", "adaptive_session_cycles");
    }
    else res.status(503).json({ error: "לא ניתן לטעון את הסבב כרגע." });
    return null;
  }
  if (!row) {
    const orgAuth = await authenticate(req, res);
    if (!orgAuth) return null;
    if (req.get("x-organization-id") !== orgAuth.organizationId) {
      res.status(403).json({ error: "יש לבחור את הארגון המתאים לפני פתיחת הסבב." });
      return null;
    }
    const { data: orgCycle, error: orgError } = await orgAuth.admin
      .from("adaptive_session_cycles")
      .select("id, scope, organization_id, child_id, current_step, profession, annual_work_plan_id")
      .eq("id", cycleId)
      .eq("scope", "organization")
      .eq("organization_id", orgAuth.organizationId)
      .maybeSingle();
    if (orgError) {
      if (isNewSchemaUnavailable(orgError)) {
        failSchema(req, res, orgError, "load_organization_cycle", "adaptive_session_cycles");
      }
      else res.status(503).json({ error: "לא ניתן לטעון את הסבב כרגע." });
      return null;
    }
    if (!orgCycle || !(await ensureCanDocumentChild(orgAuth, orgCycle.child_id))) {
      res.status(404).json({ error: "הסבב אינו זמין בהרשאות הנוכחיות." });
      return null;
    }
    const context = await authorizeScope(req, res, "organization", orgCycle.child_id);
    if (!context) return null;
    if (orgCycle.profession !== context.professionKey) {
      res.status(403).json({ error: "הסבב שייך למקצוע אחר ואינו זמין בפרופיל הזה." });
      return null;
    }
    return { context, cycle: orgCycle };
  }
  if (row.scope !== "private" || row.organization_id) {
    res.status(403).json({ error: "הסבב אינו נגיש בהקשר הפרטי." });
    return null;
  }
  const context = await authorizeScope(req, res, "private", row.child_id);
  if (!context) return null;
  if (row.profession !== context.professionKey) {
    res.status(403).json({ error: "הסבב שייך למקצוע אחר ואינו זמין בפרופיל הזה." });
    return null;
  }
  return { context, cycle: row };
}

router.post("/adaptive-session-cycles/:cycleId/steps/:stepId/record", async (req, res): Promise<void> => {
  const params = RecordAdaptiveSessionStepParams.safeParse(req.params);
  const body = RecordAdaptiveSessionStepBody.safeParse(req.body);
  if (!params.success || !body.success || !dateOnly(body.success ? body.data.sessionDate : "")) {
    res.status(400).json({ error: "פרטי התיעוד או התאריך אינם תקינים." });
    return;
  }
  try {
    const probe = await resolveCycleAuthorization(req, res, params.data.cycleId);
    if (!probe) return;
    const { context, cycle } = probe;
    const sessionDate = dateOnly(body.data.sessionDate);
    const { data: step, error: stepError } = await context.db.from("adaptive_session_steps")
      .select("*")
      .eq("id", params.data.stepId)
      .eq("cycle_id", cycle.id)
      .maybeSingle();
    if (stepError) throw stepError;
    if (!step) {
      res.status(404).json({ error: "השלב אינו זמין בסבב הזה." });
      return;
    }
    if (step.linked_private_session_id || step.linked_organization_session_id || step.status === "completed") {
      res.status(409).json({ error: "כבר נשמר תיעוד עבור השלב הזה." });
      return;
    }
    if (Number(step.step_number) !== Number(cycle.current_step)) {
      res.status(409).json({ error: "אפשר לתעד רק את המפגש הפעיל בסבב." });
      return;
    }
    const actualSupportLevel = body.data.actualSupportLevel;
    const outcome = body.data.outcome;
    const suggestion = deriveAdaptiveAdjustment(outcome, actualSupportLevel, step.difficulty_level);
    const therapistNote = safeText(body.data.therapistNote, 2000);
    const statusText = outcome === "achieved"
      ? "המטרה הושגה"
      : outcome === "needs_more_practice"
        ? "נדרש תרגול נוסף"
        : "נראתה התקדמות";
    const supportText = actualSupportLevel === "full"
      ? "תיווך מלא"
      : actualSupportLevel === "independent"
        ? "עבודה עצמאית"
        : "תיווך חלקי";
    const observations = [
      `תיעוד סבב אדפטיבי: ${statusText}; ${supportText}.`,
      therapistNote,
    ].filter(Boolean).join("\n");
    // A step has one deterministic session ID so retries update the same row
    // instead of creating duplicate clinical records after a network timeout.
    const sessionId = String(step.id);

    if (context.scope === "private") {
      // Keep this write aligned with deployed sessions columns; step goals/outcomes stay on adaptive_session_steps.
      const { error: sessionError } = await context.db.from("sessions").upsert({
        id: sessionId,
        child_id: context.childId,
        date: `${sessionDate}T12:00:00.000Z`,
        observations,
        ...(body.data.calendarOccurrenceId ? { calendar_occurrence_id: body.data.calendarOccurrenceId } : {}),
      }, { onConflict: "id" });
      if (sessionError) throw sessionError;
    } else {
      const { error: sessionError } = await context.db.from("school_clinic_sessions").upsert({
        id: sessionId,
        organization_id: context.organizationId,
        child_id: context.childId,
        therapist_id: context.userId,
        session_date: sessionDate,
        session_type: context.profession,
        calendar_event_id: body.data.calendarEventId || null,
        note: observations,
        form_data: {
          profession: context.profession,
          adaptive_cycle_step_id: step.id,
          outcome,
          actual_support_level: actualSupportLevel,
          worked_goals: step.goal_id ? [{
            id: step.goal_id,
            description: step.goal_title,
            status: outcome === "achieved" ? "achieved" : outcome === "in_progress" ? "in_progress" : "not_started",
          }] : [],
        },
      }, { onConflict: "id" });
      if (sessionError) throw sessionError;
      if (step.goal_id) {
        const progress = outcome === "achieved" ? 100 : outcome === "in_progress" ? 50 : 0;
        const { error: goalError } = await context.db.from("school_clinic_goals")
          .update({ progress, updated_at: new Date().toISOString() })
          .eq("organization_id", context.organizationId)
          .eq("child_id", context.childId)
          .eq("id", step.goal_id)
          .eq("is_active", true);
        if (goalError) throw goalError;
      }
    }

    const linkColumn = context.scope === "private"
      ? { linked_private_session_id: sessionId }
      : { linked_organization_session_id: sessionId };
    const { data: updatedRecordedStep, error: updateStepError } = await context.db
      .from("adaptive_session_steps")
      .update({
        ...linkColumn,
        status: "completed",
        outcome,
        actual_support_level: actualSupportLevel,
        therapist_note: therapistNote,
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", step.id)
      .eq("cycle_id", cycle.id)
      .is(context.scope === "private" ? "linked_private_session_id" : "linked_organization_session_id", null)
      .select("*")
      .single();
    if (updateStepError) throw updateStepError;

    const { data: nextRow, error: nextError } = await context.db.from("adaptive_session_steps")
      .select("*")
      .eq("cycle_id", cycle.id)
      .eq("step_number", Number(step.step_number) + 1)
      .maybeSingle();
    if (nextError) throw nextError;
    let nextStep = null;
    if (nextRow) {
      const { error: suggestionError } = await context.db.from("adaptive_session_steps")
        .update({
          suggested_support_level: suggestion.support,
          suggested_difficulty_level: suggestion.difficulty,
          adaptation_suggestion: suggestion.message,
          updated_at: new Date().toISOString(),
        })
        .eq("id", nextRow.id);
      if (suggestionError) throw suggestionError;
      nextStep = mapStep({
        ...nextRow,
        suggested_support_level: suggestion.support,
        suggested_difficulty_level: suggestion.difficulty,
        adaptation_suggestion: suggestion.message,
      });
    }
    const nextNumber = nextRow ? Number(step.step_number) + 1 : Number(step.step_number);
    const { data: updatedCycle, error: cycleError } = await context.db.from("adaptive_session_cycles")
      .update({
        current_step: nextNumber,
        status: nextRow ? "active" : "completed",
        updated_at: new Date().toISOString(),
      })
      .eq("id", cycle.id)
      .select("*")
      .single();
    if (cycleError) throw cycleError;
    const stepsResult = await context.db.from("adaptive_session_steps")
      .select("*")
      .eq("cycle_id", cycle.id)
      .order("step_number", { ascending: true });
    if (stepsResult.error) throw stepsResult.error;
    const response = RecordAdaptiveSessionStepResponse.parse({
      cycle: mapCycle(updatedCycle, (stepsResult.data || []).map(mapStep)),
      recordedStep: mapStep(updatedRecordedStep),
      nextStep,
      adaptationSuggestion: nextRow ? suggestion.message : "הסבב הושלם. אפשר לפתוח סבב חדש לאחר בדיקת התקדמות.",
    });
    res.json(response);
  } catch (error: any) {
    if (isNewSchemaUnavailable(error)) {
      failSchema(req, res, error, "record_adaptive_session", "unspecified");
      return;
    }
    req.log?.error({ code: "adaptive_session_record_failed" }, "Adaptive session record could not be saved");
    res.status(503).json({ error: "לא ניתן לשמור כרגע את תיעוד המפגש." });
  }
});

router.post("/adaptive-session-cycles/:cycleId/steps/:stepId/adaptation", async (req, res): Promise<void> => {
  const params = ResolveAdaptiveSessionStepAdaptationParams.safeParse(req.params);
  const body = ResolveAdaptiveSessionStepAdaptationBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "בחירת התאמת המפגש אינה תקינה." });
    return;
  }
  try {
    const probe = await resolveCycleAuthorization(req, res, params.data.cycleId);
    if (!probe) return;
    const { context, cycle } = probe;
    const { data: step, error: stepError } = await context.db.from("adaptive_session_steps")
      .select("*")
      .eq("id", params.data.stepId)
      .eq("cycle_id", cycle.id)
      .eq("step_number", Number(cycle.current_step))
      .maybeSingle();
    if (stepError) throw stepError;
    if (!step || !step.adaptation_suggestion || !step.suggested_support_level || !step.suggested_difficulty_level) {
      res.status(404).json({ error: "לא נמצאה הצעת התאמה לשלב הזה." });
      return;
    }
    const { data: updated, error: updateError } = await context.db.from("adaptive_session_steps")
      .update({
        ...(body.data.accept ? {
          target_support_level: step.suggested_support_level,
          difficulty_level: step.suggested_difficulty_level,
        } : {}),
        suggested_support_level: null,
        suggested_difficulty_level: null,
        adaptation_suggestion: "",
        updated_at: new Date().toISOString(),
      })
      .eq("id", step.id)
      .select("*")
      .single();
    if (updateError) throw updateError;
    const response = ResolveAdaptiveSessionStepAdaptationResponse.parse({
      step: mapStep(updated),
      preparationContent: isRecord(updated.preparation_content) ? updated.preparation_content : {},
    });
    res.json(response);
  } catch (error: any) {
    if (isNewSchemaUnavailable(error)) {
      failSchema(req, res, error, "resolve_adaptive_adjustment", "adaptive_session_steps");
      return;
    }
    req.log?.error({ code: "adaptive_adaptation_update_failed" }, "Adaptive suggestion could not be applied");
    res.status(503).json({ error: "לא ניתן לעדכן כרגע את הצעת ההתאמה." });
  }
});

router.put("/adaptive-session-cycles/:cycleId/steps/:stepId/preparation", async (req, res): Promise<void> => {
  const params = UpdateAdaptiveSessionPreparationParams.safeParse(req.params);
  const body = UpdateAdaptiveSessionPreparationBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "תוכן ההכנה אינו תקין." });
    return;
  }
  try {
    const probe = await resolveCycleAuthorization(req, res, params.data.cycleId);
    if (!probe) return;
    const { context, cycle } = probe;
    const { data: step, error: stepError } = await context.db.from("adaptive_session_steps")
      .select("*")
      .eq("id", params.data.stepId)
      .eq("cycle_id", cycle.id)
      .maybeSingle();
    if (stepError) throw stepError;
    if (!step || step.status !== "prepared") {
      res.status(404).json({ error: "לא נמצאה הכנה שניתן לערוך." });
      return;
    }
    const childName = String(context.child.name || "");
    const identifiers = collectKnownIdentifiers(context.child);
    const editedContent = {
      ...(isRecord(step.preparation_content) ? step.preparation_content : {}),
      opening: sanitizeAnnualPlanText(body.data.opening, childName, identifiers, 500),
      core: sanitizeAnnualPlanText(body.data.core, childName, identifiers, 1000),
      closing: sanitizeAnnualPlanText(body.data.closing, childName, identifiers, 500),
      materials: body.data.materials
        .slice(0, 10)
        .map((item) => sanitizeAnnualPlanText(item, childName, identifiers, 120))
        .filter(Boolean),
    };
    if (!editedContent.opening || !editedContent.core || !editedContent.closing) {
      res.status(400).json({ error: "יש להשאיר תוכן בכל אחד משלושת חלקי ההכנה." });
      return;
    }
    if (context.scope === "private" && step.linked_preparation_id) {
      const { data: preparation, error: preparationLoadError } = await context.db
        .from("session_preparations")
        .select("therapist_plan, activities, worksheet")
        .eq("id", step.linked_preparation_id)
        .eq("therapist_id", context.userId)
        .maybeSingle();
      if (preparationLoadError) throw preparationLoadError;
      if (preparation) {
        const therapistPlan = isRecord(preparation.therapist_plan) ? preparation.therapist_plan : {};
        const activity = Array.isArray(preparation.activities) && isRecord(preparation.activities[0])
          ? preparation.activities[0]
          : {};
        const { error: updatePreparationError } = await context.db.from("session_preparations")
          .update({
            therapist_plan: {
              ...therapistPlan,
              session_structure: [editedContent.opening, editedContent.core, editedContent.closing],
            },
            activities: [{
              ...activity,
              steps: [editedContent.opening, editedContent.core, editedContent.closing],
              materials: editedContent.materials,
            }],
            worksheet: {
              ...(isRecord(preparation.worksheet) ? preparation.worksheet : {}),
              instructions: editedContent.core,
              prompts: [editedContent.opening, editedContent.closing],
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", step.linked_preparation_id)
          .eq("therapist_id", context.userId);
        if (updatePreparationError) throw updatePreparationError;
      }
    }
    const { data: updatedStep, error: updateError } = await context.db.from("adaptive_session_steps")
      .update({
        preparation_content: editedContent,
        updated_at: new Date().toISOString(),
      })
      .eq("id", step.id)
      .eq("cycle_id", cycle.id)
      .select("*")
      .single();
    if (updateError) throw updateError;
    const response = UpdateAdaptiveSessionPreparationResponse.parse({
      step: mapStep(updatedStep),
      preparationContent: editedContent,
    });
    res.json(response);
  } catch (error: any) {
    if (isNewSchemaUnavailable(error)) {
      failSchema(req, res, error, "update_preparation", "unspecified");
      return;
    }
    req.log?.error({ code: "adaptive_preparation_edit_failed" }, "Adaptive preparation edit could not be saved");
    res.status(503).json({ error: "לא ניתן לשמור כרגע את עריכת ההכנה." });
  }
});

router.post("/adaptive-session-cycles/:cycleId/steps/:stepId/docx", async (req, res): Promise<void> => {
  const params = DownloadAdaptiveSessionPreparationDocxParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "מזהי ההכנה אינם תקינים." });
    return;
  }
  let quotaReservation: WorksheetQuotaReservation | null = null;
  let quotaOwnerId = "";
  let quotaChildId = "";
  try {
    const probe = await resolveCycleAuthorization(req, res, params.data.cycleId);
    if (!probe) return;
    const { context, cycle } = probe;
    const { data: step, error } = await context.db.from("adaptive_session_steps")
      .select("*")
      .eq("id", params.data.stepId)
      .eq("cycle_id", cycle.id)
      .maybeSingle();
    if (error) throw error;
    const content = isRecord(step?.preparation_content) ? step.preparation_content : {};
    if (!step || step.status !== "prepared" || !content.opening || !content.core || !content.closing) {
      res.status(404).json({ error: "הכנת המפגש אינה זמינה להורדה." });
      return;
    }
    const professionModule = getWorksheetProfessionModule(context.profession);
    const identifiers = collectKnownIdentifiers(context.child);
    const clean = (value: unknown, max = 700) =>
      sanitizeAnnualPlanText(value, String(context.child.name || ""), identifiers, max);
    const age = Number(context.child.age);
    const professionKey = resolveWorksheetProfession(context.profession);
    let worksheet: StandaloneWorksheetDocxData | undefined;
    let worksheetNotice: string | undefined;
    let worksheetProfileComplete = context.scope === "private"
      ? hasCompleteWorksheetProfile(context.child, context.profession)
      : false;
    if (context.scope === "organization") {
      const { data: childProfile, error: profileError } = await context.db
        .from("school_clinic_child_profiles")
        .select("profession, content")
        .eq("organization_id", context.organizationId)
        .eq("child_id", context.childId)
        .eq("therapist_id", context.userId)
        .maybeSingle();
      if (profileError) throw profileError;
      worksheetProfileComplete = Boolean(
        childProfile
        && isOrganizationProfileComplete(childProfile.content, childProfile.profession)
        && resolveWorksheetProfession(childProfile.profession) === professionKey,
      );
    }
    const professionTemplates = professionModule?.implementation === "implemented"
      ? professionModule.templateIds
      : [];
    const goalTemplateIds = getWorksheetGoalTemplateIds(context.profession, {
      description: safeText(step.goal_title, 500),
      category: safeText(step.goal_area, 120),
    });
    const ageEligibleTemplateIds = Number.isFinite(age) && worksheetProfileComplete && professionKey
      ? professionTemplates.filter((candidate) => {
          const template = VISUAL_WORKSHEET_CATALOG[candidate as keyof typeof VISUAL_WORKSHEET_CATALOG];
          const range = template?.ageRange.match(/^(\d+(?:\.\d+)?)[–-](\d+(?:\.\d+)?)$/);
          return Boolean(
            template
            && range
            && age >= Number(range[1])
            && age <= Number(range[2]),
          );
        })
      : undefined;
    const templateId = ageEligibleTemplateIds
      ? selectFirstPreferredWorksheetTemplate(goalTemplateIds, ageEligibleTemplateIds)
      : undefined;
    if (templateId && professionModule && professionKey) {
      const template = VISUAL_WORKSHEET_CATALOG[templateId as keyof typeof VISUAL_WORKSHEET_CATALOG];
      const difficulty = getWorksheetDifficultyForAge(age);
      const visualSpec = buildWorksheetImageSpec({
        profession: professionKey,
        templateId,
        difficulty,
      });
      if (template && visualSpec) {
        const safeWorksheet: SafeVisualWorksheet = {
          templateId: templateId as SafeVisualWorksheet["templateId"],
          activityType: template.activityType,
          skill: professionModule.templateSkills?.[templateId] || template.skill,
          difficulty,
          ageRange: template.ageRange,
          ...(step.goal_id ? { approvedGoalId: String(step.goal_id) } : {}),
        };
        const instruction = professionModule.templateInstructions?.[templateId] || template.instructions;
        try {
          quotaReservation = await worksheetQuota.reserve(context.userId, context.childId);
          quotaOwnerId = context.userId;
          quotaChildId = context.childId;
          worksheet = {
            worksheet: safeWorksheet,
            templateTitle: professionModule.templateTitles?.[templateId] || template.title,
            skill: professionModule.templateSkills?.[templateId] || template.skill,
            instructions: instruction,
            professionLabel: professionModule.label,
            visualSpec,
          };
        } catch (error) {
          if (error instanceof WorksheetQuotaExceededError) {
            worksheetNotice = `דף העבודה לא צורף כי הגעת למכסה של ${WORKSHEET_DAILY_LIMIT} דפים לתיק הזה להיום. אפשר לנסות שוב מחר.`;
          } else if (error instanceof WorksheetQuotaUnavailableError) {
            worksheetNotice = "דף העבודה לא צורף כי לא ניתן לבדוק כרגע את המכסה. מערך המפגש נשמר להורדה.";
          } else {
            throw error;
          }
        }
      }
    } else {
      worksheetNotice = worksheetProfileComplete
        ? "לא נמצאה תבנית חזותית מתאימה למטרה, למקצוע ולטווח הגיל. הקובץ כולל את מערך המפגש בלבד."
        : "דף העבודה לא צורף כי נדרש פרופיל מקצועי מלא. הקובץ כולל את מערך המפגש בלבד.";
    }
    const docx = await createSessionPreparationDocx({
      guide: {
        professionLabel: professionModule?.label || context.professionKey,
        ageBand: Number(context.child.age) ? `גיל ${Number(context.child.age)}` : "לא צוין",
        goalDescription: clean(step.goal_title, 400),
        goalOrigin: "approved_goal",
        activityName: clean(step.planned_activity || step.goal_title, 350),
        points: [
          `1. פתיחה וגיוס: ${clean(content.opening, 500)}`,
          `2. פעילות ליבה: ${clean(content.core, 900)}`,
          `3. סיום והכללה: ${clean(content.closing, 500)}`,
          clean(content.supportDescription, 250),
        ].filter(Boolean),
        materials: Array.isArray(content.materials)
          ? content.materials.slice(0, 8).map((item: unknown) => clean(item, 120)).filter(Boolean)
          : [],
        childNameToRedact: String(context.child.name || "") || undefined,
      },
      ...(worksheet ? { worksheet } : {}),
      ...(worksheetNotice ? { worksheetNotice } : {}),
    });
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    res.setHeader("X-StepUp-Worksheet-Included", worksheet ? "true" : "false");
    res.setHeader("Content-Disposition", `attachment; filename="adaptive-session-preparation-${Number(step.step_number)}.docx"`);
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.status(200).send(docx);
    quotaReservation = null;
  } catch (error: any) {
    if (quotaReservation) {
      try {
        await worksheetQuota.release(
          quotaOwnerId,
          quotaChildId,
          quotaReservation,
        );
      } catch {
        req.log?.warn({ code: "adaptive_worksheet_quota_release_failed" }, "Adaptive worksheet quota reservation could not be released");
      }
    }
    if (isNewSchemaUnavailable(error)) {
      failSchema(req, res, error, "download_preparation", "unspecified");
      return;
    }
    req.log?.error({ code: "adaptive_preparation_docx_failed" }, "Adaptive preparation DOCX could not be generated");
    res.status(500).json({ error: "לא ניתן להוריד כרגע את הכנת המפגש." });
  }
});

export default router;
