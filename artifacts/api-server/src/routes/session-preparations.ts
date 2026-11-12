import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { checkSubscriptionAccess } from "../lib/subscription";
import { normalizeWorksheetInput } from "../lib/visual-worksheets";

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
    return res.status(500).json({ error: error.message || "לא ניתן לטעון את ההכנות" });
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
    return res.status(500).json({ error: error.message || "לא ניתן לטעון את דף העבודה" });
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
    return res.status(500).json({ error: error.message || "לא ניתן לטעון את ההכנה" });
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
    return res.status(500).json({ error: error.message || "לא ניתן לשמור את ההכנה" });
  }
});

export default router;