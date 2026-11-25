import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { DownloadStandaloneVisualWorksheetDocxBody } from "@workspace/api-zod";
import { checkSubscriptionAccess } from "../lib/subscription";
import {
  createStandaloneWorksheetDocx,
} from "../lib/visual-worksheet-docx";
import {
  VISUAL_WORKSHEET_CATALOG,
  type SafeVisualWorksheet,
} from "../lib/visual-worksheets";

const router: IRouter = Router();
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function callerClient(authHeader: string) {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  if (!url || !anonKey) throw new Error("Missing authenticated database configuration");
  return createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function activeGoalForChild(yearlyGoals: unknown, goalId: string) {
  if (!Array.isArray(yearlyGoals)) return null;
  for (let index = 0; index < yearlyGoals.length; index += 1) {
    const rawGoal = yearlyGoals[index];
    const goal = rawGoal && typeof rawGoal === "object" && !Array.isArray(rawGoal)
      ? rawGoal as Record<string, unknown>
      : {};
    const id = typeof goal.id === "string" && goal.id.trim()
      ? goal.id.trim()
      : `legacy-goal-${index}`;
    if (id !== goalId || goal.status === "achieved") continue;
    const description = typeof rawGoal === "string"
      ? rawGoal.trim()
      : typeof goal.description === "string"
        ? goal.description.trim()
        : "";
    return description ? { description } : null;
  }
  return null;
}

function templateMatchesAge(templateId: string, age: number): boolean {
  const template =
    VISUAL_WORKSHEET_CATALOG[templateId as keyof typeof VISUAL_WORKSHEET_CATALOG];
  const range = template?.ageRange.match(/^(\d+(?:\.\d+)?)[–-](\d+(?:\.\d+)?)$/);
  if (!range) return false;
  return age >= Number(range[1]) && age <= Number(range[2]);
}

function safeLabel(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const label = value.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  return label ? label.slice(0, 80) : undefined;
}

router.post("/visual-worksheets/docx", async (req, res): Promise<void> => {
  const parsed = DownloadStandaloneVisualWorksheetDocxBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "בחירת דף העבודה אינה תקינה" });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader) {
    res.status(401).json({ error: "יש להתחבר כדי להוריד דף עבודה" });
    return;
  }

  try {
    const supabase = callerClient(authHeader);
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      res.status(401).json({ error: "ההתחברות אינה תקפה. יש להתחבר מחדש." });
      return;
    }

    const subscription = await checkSubscriptionAccess(supabase, user.id);
    if (!subscription.allowed) {
      res.status(subscription.status).json(subscription.payload);
      return;
    }

    // This is intentionally a read-only, RLS-scoped lookup. Do not select the
    // child's name or profile/clinical narrative for artwork generation.
    const { data: child, error: childError } = await supabase
      .from("children")
      .select("id, age, yearly_goals")
      .eq("id", parsed.data.childId)
      .maybeSingle();
    if (childError) {
      req.log?.warn({ code: "worksheet_child_lookup_failed" }, "Standalone worksheet access lookup failed");
      res.status(503).json({ error: "לא ניתן לבדוק כרגע את הגישה לתיק. אפשר לנסות שוב." });
      return;
    }
    if (!child) {
      res.status(404).json({ error: "התיק אינו זמין בהרשאות הנוכחיות" });
      return;
    }

    const template =
      VISUAL_WORKSHEET_CATALOG[parsed.data.templateId as keyof typeof VISUAL_WORKSHEET_CATALOG];
    if (!template || !templateMatchesAge(parsed.data.templateId, Number(child.age))) {
      res.status(422).json({ error: "התבנית שנבחרה אינה מתאימה לטווח הגיל של התיק" });
      return;
    }

    let goalDescription: string | undefined;
    if (parsed.data.goalId) {
      const goal = activeGoalForChild(child.yearly_goals, parsed.data.goalId);
      if (!goal) {
        res.status(422).json({ error: "המטרה אינה פעילה או שאינה משויכת לתיק הזה" });
        return;
      }
      goalDescription = goal.description;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("profession")
      .eq("id", user.id)
      .maybeSingle();
    const worksheet: SafeVisualWorksheet = {
      templateId: parsed.data.templateId as SafeVisualWorksheet["templateId"],
      activityType: template.activityType,
      skill: template.skill,
      difficulty: parsed.data.difficulty,
      ageRange: template.ageRange,
    };
    const docx = await createStandaloneWorksheetDocx({
      worksheet,
      goalDescription,
      professionLabel: safeLabel(profile?.profession),
    });

    const filename = `דף-עבודה-${parsed.data.templateId}.docx`;
    res.setHeader("Content-Type", DOCX_MIME);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    );
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.status(200).send(docx);
  } catch (error) {
    req.log?.error({ code: "worksheet_docx_generation_failed" }, "Standalone worksheet DOCX generation failed");
    res.status(500).json({ error: "לא ניתן ליצור את קובץ ה-Word כרגע. אפשר לנסות שוב." });
  }
});

export default router;
