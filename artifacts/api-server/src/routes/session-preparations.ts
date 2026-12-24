import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import {
  CreateSessionPreparationTemplateFallbackBody,
  CreateSessionPreparationTemplateFallbackResponse,
} from "@workspace/api-zod";
import { checkSubscriptionAccess } from "../lib/subscription";
import {
  buildTemplatePreparationFallback,
  normalizeWorksheetInput,
  VISUAL_WORKSHEET_CATALOG,
} from "../lib/visual-worksheets";
import { resolveClinicalAgeFromProfile } from "../lib/clinical-age";
import { respondWithInternalError } from "../lib/http-errors";
import { getWorksheetProfessionModule } from "@workspace/stepup-catalog/worksheet-professions";
import {
  chooseSessionPreparationGoal,
  loadSessionPreparationGoals,
} from "../lib/session-preparation-goals";
import { hasCompleteWorksheetProfile } from "../lib/worksheet-profile";

const router: IRouter = Router();

function clientFor(authHeader: string) {
  return createClient(
    process.env.VITE_SUPABASE_URL ?? "",
    process.env.VITE_SUPABASE_ANON_KEY ?? "",
    {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}

async function authenticate(req: any, res: any) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }
  const supabase = clientFor(authHeader);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    res.status(401).json({ error: "User not found" });
    return null;
  }
  const subscription = await checkSubscriptionAccess(supabase, user.id);
  if (!subscription.allowed) {
    res.status(subscription.status).json(subscription.payload);
    return null;
  }
  return { supabase, user };
}

function publicWorksheet(value: unknown) {
  const safe = normalizeWorksheetInput(value) || {};
  const visual = safe.visual;
  if (visual && typeof visual === "object" && !Array.isArray(visual)) {
    const childVisual = { ...(visual as Record<string, unknown>) };
    delete childVisual.approvedGoalId;
    safe.visual = childVisual;
  }
  return safe;
}

router.post("/session-preparations/template-fallback", async (req, res): Promise<void> => {
  try {
    const auth = await authenticate(req, res);
    if (!auth) return;

    const parsedBody = CreateSessionPreparationTemplateFallbackBody.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: "בחירות ההכנה אינן תקינות" });
      return;
    }
    const body = parsedBody.data;
    const { childId, templateId, targetGoalId, scaffoldingLevel, themeInterest } = body;
    const { data: profile, error: profileError } = await auth.supabase
      .from("profiles")
      .select("profession")
      .eq("id", auth.user.id)
      .maybeSingle();
    if (profileError) {
      req.log?.warn({
        stage: "template_fallback_profile_lookup",
        postgrestCode: profileError.code || null,
      }, "Template fallback profile lookup failed");
      res.status(503).json({ error: "לא ניתן לטעון כרגע את פרטי המקצוע. אפשר לנסות שוב.", code: "profile_lookup_unavailable" });
      return;
    }
    if (!profile?.profession) {
      req.log?.warn(
        { stage: "template_fallback_profession_missing" },
        "Template fallback profession lookup failed",
      );
      res.status(422).json({ error: "לא ניתן לאמת את המקצוע לצורך בחירת תבנית" });
      return;
    }
    const professionModule = getWorksheetProfessionModule(profile.profession);
    if (
      !professionModule ||
      professionModule.implementation !== "implemented" ||
      !professionModule.templateIds.includes(templateId)
    ) {
      res.status(422).json({ error: "התבנית אינה מאושרת למקצוע שלך" });
      return;
    }
    const sessionDate =
      body.sessionDate instanceof Date
        ? body.sessionDate.toISOString().slice(0, 10)
        : body.sessionDate;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(sessionDate) ||
      Number.isNaN(Date.parse(`${sessionDate}T00:00:00Z`)) ||
      new Date(`${sessionDate}T00:00:00Z`).toISOString().slice(0, 10) !== sessionDate
    ) {
      res.status(400).json({ error: "תאריך המפגש אינו תקין" });
      return;
    }
    const { data: child, error: childError } = await auth.supabase
      .from("children")
      .select("*")
      .eq("id", childId)
      .maybeSingle();
    if (childError) {
      req.log?.warn({
        stage: "template_fallback_child_lookup",
        postgrestCode: childError.code || null,
      }, "Template fallback child lookup failed");
      res.status(503).json({ error: "לא ניתן לטעון כרגע את פרטי התיק. אפשר לנסות שוב.", code: "child_lookup_unavailable" });
      return;
    }
    if (!child) {
      res.status(404).json({ error: "לא נמצא תיק ילד/ה נגיש" });
      return;
    }
    if (!hasCompleteWorksheetProfile(child, profile.profession)) {
      res.status(422).json({
        error: "כדי להכין מפגש יש להשלים פרופיל ילד/ה: גיל ולפחות 3 מתוך 6 תחומי התפקוד.",
      });
      return;
    }

    const approvedGoals = await loadSessionPreparationGoals(
      auth.supabase,
      childId,
      child,
      profile.profession,
      (details) => req.log?.warn(details, "Session preparation goal lookup used child-record fallback"),
    );
    const { data: recentSessions, error: recentSessionsError } = await auth.supabase
      .from("sessions")
      .select("observations")
      .eq("child_id", childId)
      .eq("therapist_id", auth.user.id)
      .order("date", { ascending: false })
      .limit(8);
    if (recentSessionsError) {
      req.log?.warn({
        stage: "template_fallback_recent_sessions",
        postgrestCode: recentSessionsError.code || null,
      }, "Template fallback session history lookup failed");
      res.status(503).json({ error: "לא ניתן לטעון כרגע את היסטוריית המפגשים. אפשר לנסות שוב.", code: "session_history_unavailable" });
      return;
    }
    const selectedGoal = targetGoalId
      ? approvedGoals.find((goal) => goal.id === targetGoalId) || null
      : chooseSessionPreparationGoal(approvedGoals, recentSessions || []);
    if (targetGoalId && !selectedGoal) {
      res.status(422).json({ error: "המטרה שנבחרה אינה פעילה או אינה שייכת למקצוע הנוכחי" });
      return;
    }

    const age = resolveClinicalAgeFromProfile(child).age;
    if (age === null) {
      res.status(422).json({ error: "לא נמצא גיל תקין בתיק כדי לבחור תבנית מתאימה" });
      return;
    }
    const fallback = buildTemplatePreparationFallback({
      profession: profile.profession,
      templateId,
      childAge: age,
      ...(selectedGoal
        ? {
            approvedGoal: {
              id: selectedGoal.id,
              description: selectedGoal.description,
              category: selectedGoal.category,
            },
          }
        : {
            workFocus: {
              description: VISUAL_WORKSHEET_CATALOG[templateId].skill,
              category: VISUAL_WORKSHEET_CATALOG[templateId].skill,
            },
          }),
      themeInterest,
      scaffoldingLevel,
    });
    if (!fallback) {
      res.status(422).json({
        error: "התבנית אינה מתאימה למיומנות המטרה או לטווח הגיל שנבחר",
      });
      return;
    }

    const { _metadata, ...preparation } = fallback;
    const row = {
      therapist_id: auth.user.id,
      child_id: childId,
      session_id: null,
      session_date: sessionDate,
      status: "ready",
      therapist_instruction:
        typeof body.therapistInstruction === "string"
          ? body.therapistInstruction.trim().slice(0, 1000)
          : "",
      therapist_plan: preparation.therapist_plan,
      activities: preparation.activities,
      materials: preparation.materials,
      goal_links: preparation.goal_links,
      worksheet: preparation.worksheet,
      generation_metadata: {
        source: "stepup_template",
        used_fallback: true,
        fallback_source: "stepup_visual_worksheet_library",
            selected_goal_id: selectedGoal?.id || null,
        ..._metadata,
        generated_at: new Date().toISOString(),
      },
    };
    const { data, error } = await auth.supabase
      .from("session_preparations")
      .insert([row])
      .select("*")
      .maybeSingle();
    if (error) {
      req.log?.error({ error: error.message }, "Template fallback save failed");
      res.status(500).json({ error: "לא ניתן לשמור את התבנית כרגע" });
      return;
    }
    if (!data) {
      res.status(500).json({ error: "לא התקבל אישור לשמירת התבנית" });
      return;
    }
    const responseBody = CreateSessionPreparationTemplateFallbackResponse.safeParse({
      preparation: publicPreparation(data),
    });
    if (!responseBody.success) {
      req.log?.error({ issues: responseBody.error.issues.length }, "Template fallback response validation failed");
      res.status(500).json({ error: "לא ניתן לאמת את ההכנה שנשמרה" });
      return;
    }
    res.status(201).json(responseBody.data);
  } catch (error: any) {
    req.log?.error({ error: error?.name || "Error" }, "Template fallback request failed");
    res.status(500).json({ error: "לא ניתן ליצור תבנית למפגש כרגע" });
  }
});

export function publicPreparation(row: any, worksheetOnly = false) {
  if (worksheetOnly) {
    return {
      id: row.id,
      child_id: row.child_id,
      session_date: row.session_date,
      status: row.status,
      worksheet: publicWorksheet(row.worksheet),
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
  return row;
}

router.get("/session-preparations", async (req, res) => {
  try {
    const auth = await authenticate(req, res);
    if (!auth) return;
    const childId = String(req.query.childId || "").trim();
    if (!childId) return res.status(400).json({ error: "childId required" });
    const { data, error } = await auth.supabase
      .from("session_preparations")
      .select("*")
      .eq("child_id", childId)
      .order("session_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) return res.status(400).json({ error: error.message });
    return res.status(200).json({ preparations: (data || []).map((row) => publicPreparation(row)) });
  } catch (error: any) {
    return respondWithInternalError(req, res, error);
  }
});

router.get("/session-preparations/:id/worksheet", async (req, res) => {
  try {
    const auth = await authenticate(req, res);
    if (!auth) return;
    const { data, error } = await auth.supabase
      .from("session_preparations")
      .select("id, child_id, session_date, status, worksheet, created_at, updated_at")
      .eq("id", req.params.id)
      .maybeSingle();
    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "preparation_not_found" });
    return res.status(200).json({ preparation: publicPreparation(data, true) });
  } catch (error: any) {
    return respondWithInternalError(req, res, error);
  }
});

router.get("/session-preparations/:id", async (req, res) => {
  try {
    const auth = await authenticate(req, res);
    if (!auth) return;
    const { data, error } = await auth.supabase
      .from("session_preparations")
      .select("*")
      .eq("id", req.params.id)
      .maybeSingle();
    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "preparation_not_found" });
    return res.status(200).json({ preparation: publicPreparation(data) });
  } catch (error: any) {
    return respondWithInternalError(req, res, error);
  }
});

router.patch("/session-preparations/:id", async (req, res) => {
  try {
    const auth = await authenticate(req, res);
    if (!auth) return;
    const body = req.body || {};
    const { data: existing, error: existingError } = await auth.supabase
      .from("session_preparations")
      .select("id, child_id")
      .eq("id", req.params.id)
      .maybeSingle();
    if (existingError) return res.status(400).json({ error: existingError.message });
    if (!existing) return res.status(404).json({ error: "preparation_not_found" });
    const patch: Record<string, unknown> = {};
    for (const field of [
      "therapist_instruction",
      "therapist_plan",
      "activities",
      "materials",
      "goal_links",
      "worksheet",
    ]) {
      if (Object.prototype.hasOwnProperty.call(body, field)) patch[field] = body[field];
    }
    if (Object.prototype.hasOwnProperty.call(patch, "worksheet")) {
      const worksheet = normalizeWorksheetInput(patch.worksheet);
      if (!worksheet) {
        res.status(400).json({ error: "תוכן דף העבודה אינו תקין" });
        return;
      }
      const visual = worksheet.visual as { approvedGoalId?: string } | undefined;
      if (visual?.approvedGoalId) {
        const { data: child } = await auth.supabase
          .from("children")
          .select("yearly_goals")
          .eq("id", existing.child_id)
          .maybeSingle();
        const approved = Array.isArray(child?.yearly_goals) ? child.yearly_goals : [];
        const isApproved = approved.some((goal: any) => String(goal?.id || "") === visual.approvedGoalId);
        if (!isApproved) {
          res.status(400).json({ error: "אפשר לקשר רק מטרה מאושרת" });
          return;
        }
      }
      patch.worksheet = worksheet;
    }
    if (Array.isArray(patch.goal_links)) {
      const { data: child } = await auth.supabase
        .from("children")
        .select("yearly_goals")
        .eq("id", existing.child_id)
        .maybeSingle();
      const approved = Array.isArray(child?.yearly_goals) ? child.yearly_goals : [];
      const approvedIds = new Set(approved.map((goal: any) => String(goal?.id || "")));
      const approvedDescriptions = new Set(
        approved.map((goal: any) => String(goal?.description || goal || "").trim()).filter(Boolean),
      );
      patch.goal_links = patch.goal_links
        .map((goal: any) => {
          const id = String(goal?.id || goal?.goal_id || "");
          const description = String(goal?.description || "").trim();
          const approvedGoal = approved.find(
            (candidate: any) =>
              (id && approvedIds.has(id) && String(candidate?.id || "") === id) ||
              (description && approvedDescriptions.has(description) && String(candidate?.description || candidate || "").trim() === description),
          );
          return approvedGoal
            ? { id: approvedGoal.id, description: String(approvedGoal.description || approvedGoal).trim() }
            : null;
        })
        .filter(Boolean);
    }
    if (typeof patch.therapist_instruction === "string") {
      patch.therapist_instruction = patch.therapist_instruction.trim().slice(0, 4000);
    }
    if (!Object.keys(patch).length) return res.status(400).json({ error: "אין שדות לעדכון" });
    patch.updated_at = new Date().toISOString();
    const { data, error } = await auth.supabase
      .from("session_preparations")
      .update(patch)
      .eq("id", req.params.id)
      .select("*")
      .maybeSingle();
    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "preparation_not_found" });
    return res.status(200).json({ preparation: publicPreparation(data) });
  } catch (error: any) {
    return respondWithInternalError(req, res, error);
  }
});

export default router;
