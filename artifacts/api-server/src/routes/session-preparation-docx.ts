import { randomBytes } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { createClient } from "@supabase/supabase-js";
import { RedeemSessionPreparationDocxBody } from "@workspace/api-zod";
import {
  buildWorksheetImageSpec,
  getWorksheetGoalTemplateIds,
  getWorksheetProfessionModule,
  isWorksheetTemplateCompatibleForProfession,
  resolveWorksheetProfession,
} from "@workspace/stepup-catalog/worksheet-professions";
import { buildEmailBrandHeader, buildEmailDocument } from "../lib/email-brand";
import { isEmailDeliveryDisabled, sendEmailViaProvider } from "../lib/email-delivery";
import { checkSubscriptionAccess } from "../lib/subscription";
import { documentDeliveryAppOrigin } from "../lib/public-app-url";
import { hashDeliveryToken } from "../lib/document-delivery-security";
import { resolveClinicalAgeFromProfile } from "../lib/clinical-age";
import { loadSessionPreparationGoals } from "../lib/session-preparation-goals";
import { hasCompleteWorksheetProfile } from "../lib/worksheet-profile";
import {
  normalizeVisualWorksheet,
  SESSION_SCAFFOLDING_LEVELS,
  VISUAL_WORKSHEET_CATALOG,
  type SafeVisualWorksheet,
} from "../lib/visual-worksheets";
import { createSessionPreparationDocx } from "../lib/visual-worksheet-docx";
import {
  WORKSHEET_DAILY_LIMIT,
  WorksheetQuotaExceededError,
  worksheetQuota,
  type WorksheetQuotaReservation,
} from "../lib/worksheet-usage-quota";
import {
  selectClinicalDecisionEngineKnowledge,
  selectGoalAlignedKnowledgeActivity,
} from "./smart-content/engine";

const router: IRouter = Router();
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const DELIVERY_TTL_MS = 24 * 60 * 60 * 1000;
const DELIVERY_KEY = "session_preparation_docx_delivery";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function callerClient(authHeader: string) {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  if (!url || !anonKey) throw new Error("Missing authenticated database configuration");
  return createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function safeObject(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, any>
    : {};
}

function ageBand(age: number): string {
  if (age < 3) return "0–2";
  if (age < 7) return "3–6";
  if (age < 10) return "7–9";
  if (age < 13) return "10–12";
  return "13 ומעלה";
}

function templateMatchesAge(templateId: string, age: number): boolean {
  const template = VISUAL_WORKSHEET_CATALOG[
    templateId as keyof typeof VISUAL_WORKSHEET_CATALOG
  ];
  const range = template?.ageRange.match(/^(\d+(?:\.\d+)?)[–-](\d+(?:\.\d+)?)$/);
  return Boolean(range && age >= Number(range[1]) && age <= Number(range[2]));
}

function profileHeaders(req: Request, res: Response) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    res.status(401).json({ error: "יש להתחבר כדי לפתוח מסמך הכנה" });
    return null;
  }
  return authHeader;
}

async function authenticate(authHeader: string, res: Response) {
  const supabase = callerClient(authHeader);
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    res.status(401).json({ error: "ההתחברות אינה תקפה. יש להתחבר מחדש." });
    return null;
  }
  const subscription = await checkSubscriptionAccess(supabase, user.id);
  if (!subscription.allowed) {
    res.status(subscription.status).json(subscription.payload);
    return null;
  }
  return { supabase, user };
}

async function reserveQuota(
  req: Request,
  res: Response,
  therapistId: string,
  childId: string,
): Promise<WorksheetQuotaReservation | null> {
  try {
    return await worksheetQuota.reserve(therapistId, childId);
  } catch (error) {
    if (error instanceof WorksheetQuotaExceededError) {
      res.status(429).json({
        error: `הגעת למכסה של ${WORKSHEET_DAILY_LIMIT} דפי עבודה לתיק הזה להיום. אפשר לנסות שוב מחר.`,
      });
      return null;
    }
    req.log?.warn(
      { code: "session_preparation_worksheet_quota_unavailable" },
      "Session preparation worksheet quota could not be checked",
    );
    res.status(503).json({ error: "לא ניתן לבדוק כרגע את מכסת דפי העבודה. אפשר לנסות שוב." });
    return null;
  }
}

async function releaseQuota(
  req: Request,
  therapistId: string,
  childId: string,
  reservation: WorksheetQuotaReservation | null,
): Promise<void> {
  if (!reservation) return;
  try {
    await worksheetQuota.release(therapistId, childId, reservation);
  } catch {
    req.log?.error(
      { code: "session_preparation_worksheet_quota_release_failed" },
      "Session preparation worksheet quota reservation could not be released",
    );
  }
}

function buildEmail(token: string) {
  const url = `${documentDeliveryAppOrigin()}/session-preparation-docx-download?token=${encodeURIComponent(token)}`;
  return {
    subject: "הכנה למפגש מוכנה להורדה · STEPUP",
    text: [
      "שלום,",
      "",
      "מסמך הכנה למפגש מוכן באזור המאובטח של StepUp.",
      "לפתיחת המסמך ולהורדת קובץ Word יש להתחבר לחשבון המטפל/ת.",
      `פתיחה: ${url}`,
      "",
      "הקישור תקף ל-24 שעות וניתן למימוש חד-פעמי.",
      "צוות STEPUP",
    ].join("\n"),
    html: buildEmailDocument([
      buildEmailBrandHeader(),
      "<p>שלום,</p>",
      "<p>מסמך הכנה למפגש מוכן באזור המאובטח של StepUp.</p>",
      "<p>לפתיחת המסמך ולהורדת קובץ Word יש להתחבר לחשבון המטפל/ת.</p>",
      `<p><a href="${url}">פתיחת המסמך המאובטח</a></p>`,
      "<p>הקישור תקף ל-24 שעות וניתן למימוש חד-פעמי.</p>",
      "<p>צוות STEPUP</p>",
    ].join("")),
  };
}

async function buildPreparationDocx(
  supabase: ReturnType<typeof callerClient>,
  userId: string,
  preparation: Record<string, any>,
) {
  const { data: child, error: childError } = await supabase
    .from("children")
    .select("*")
    .eq("id", preparation.child_id)
    .maybeSingle();
  if (childError) throw new Error("לא ניתן לבדוק כרגע את הגישה לתיק");
  if (!child) throw new Error("התיק אינו זמין בהרשאות הנוכחיות");
  if (!hasCompleteWorksheetProfile(child)) {
    throw new Error("כדי להפיק את המסמך יש להשלים פרופיל ילד/ה: גיל ולפחות 3 מתוך 6 תחומי התפקוד.");
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("profession")
    .eq("id", userId)
    .maybeSingle();
  const profession = typeof profile?.profession === "string" ? profile.profession : "";
  const professionModule = getWorksheetProfessionModule(profession);
  const professionKey = resolveWorksheetProfession(profession);
  if (profileError || !professionModule || !professionKey || professionModule.implementation !== "implemented") {
    throw new Error("המקצוע בתיק אינו זמין ליצירת המסמך");
  }

  const resolvedAge = resolveClinicalAgeFromProfile(child).age;
  if (resolvedAge === null) {
    throw new Error("לא נמצא גיל תקין בפרופיל הילד/ה");
  }
  const metadata = safeObject(preparation.generation_metadata);
  const savedFocus = safeObject(metadata.single_goal_focus);
  const approvedGoals = await loadSessionPreparationGoals(
    supabase,
    preparation.child_id,
    child,
    profession,
  );
  const requestedGoalId =
    savedFocus.origin === "approved_goal" && typeof savedFocus.id === "string"
      ? savedFocus.id
      : Array.isArray(preparation.goal_links) && typeof preparation.goal_links[0]?.id === "string"
        ? preparation.goal_links[0].id
        : "";
  const approvedGoal = approvedGoals.find((goal) => goal.id === requestedGoalId) || null;
  const knowledge = selectClinicalDecisionEngineKnowledge(
    { ...child, age: resolvedAge, yearly_goals: approvedGoal ? [approvedGoal] : [] },
    profession,
    [],
    approvedGoal || undefined,
  );
  const knowledgeActivities = (knowledge.domains || []).flatMap((domain: any) =>
    (domain.activities || []).map((activity: any) => ({
      ...activity,
      domain: domain.domain_name,
      scaffolding: domain.scaffolding,
    })),
  );
  const savedActivityName =
    typeof preparation.activities?.[0]?.name === "string"
      ? preparation.activities[0].name
      : "";
  const activity = approvedGoal
    ? (() => {
        const aligned = selectGoalAlignedKnowledgeActivity(knowledge, approvedGoal);
        if (!aligned) return null;
        return {
          ...aligned.activity,
          domain: aligned.domain.domain_name,
          scaffolding: aligned.domain.scaffolding,
        };
      })()
    : knowledgeActivities.find((item: any) =>
        item.name === savedActivityName ||
        item.name === savedFocus.activity,
      ) || null;

  const focusDescription = approvedGoal?.description ||
    (savedFocus.origin === "profession_library" && typeof savedFocus.description === "string"
      ? savedFocus.description
      : "") ||
    (typeof activity?.goal === "string" && activity.goal.trim()
      ? activity.goal.trim()
      : typeof activity?.domain === "string"
        ? activity.domain
        : "");
  if (!focusDescription) {
    throw new Error("לא נמצא מיקוד יחיד ומאומת בהכנה. צרו הכנה חדשה לפני הפקת הקובץ.");
  }
  const goalForMatching = {
    description: focusDescription,
    category: approvedGoal?.category ||
      (typeof savedFocus.domain === "string" ? savedFocus.domain : activity?.domain || ""),
  };
  const savedVisual = normalizeVisualWorksheet(preparation.worksheet?.visual);
  const visualIsCompatible = (visual: SafeVisualWorksheet | null) => Boolean(
    visual &&
    professionModule.templateIds.includes(visual.templateId) &&
    templateMatchesAge(visual.templateId, resolvedAge) &&
    (!visual.approvedGoalId || visual.approvedGoalId === approvedGoal?.id) &&
    (!approvedGoal || isWorksheetTemplateCompatibleForProfession(profession, visual.templateId, approvedGoal)),
  );

  let selectedVisual = visualIsCompatible(savedVisual) ? savedVisual : null;
  if (!selectedVisual) {
    const mappedTemplates = getWorksheetGoalTemplateIds(profession, goalForMatching);
    const templateId = mappedTemplates.find((id) =>
      professionModule.templateIds.includes(id) && templateMatchesAge(id, resolvedAge),
    );
    if (templateId) {
      const template = VISUAL_WORKSHEET_CATALOG[
        templateId as keyof typeof VISUAL_WORKSHEET_CATALOG
      ];
      if (template) {
        selectedVisual = {
          templateId: templateId as SafeVisualWorksheet["templateId"],
          activityType: template.activityType,
          skill: professionModule.templateSkills?.[templateId] || template.skill,
          difficulty: (metadata.selected_difficulty === "medium" || metadata.selected_difficulty === "challenge"
            ? metadata.selected_difficulty
            : template.difficulty) as SafeVisualWorksheet["difficulty"],
          ageRange: template.ageRange,
          ...(approvedGoal ? { approvedGoalId: approvedGoal.id } : {}),
        };
      }
    }
  }

  const visualSpec = selectedVisual
    ? buildWorksheetImageSpec({
        profession: professionKey,
        templateId: selectedVisual.templateId,
        difficulty: selectedVisual.difficulty,
      })
    : undefined;
  if (selectedVisual && !visualSpec) {
    selectedVisual = null;
  }
  const template = selectedVisual
    ? VISUAL_WORKSHEET_CATALOG[selectedVisual.templateId]
    : null;
  const activityName =
    activity?.name ||
    (template
      ? professionModule.templateTitles?.[selectedVisual!.templateId] || template.title
      : "בחירת פעילות לפי המטרה המאושרת ותוכנית הטיפול");
  const supportKey =
    typeof metadata.selected_scaffolding_level === "string" &&
    metadata.selected_scaffolding_level in SESSION_SCAFFOLDING_LEVELS
      ? metadata.selected_scaffolding_level as keyof typeof SESSION_SCAFFOLDING_LEVELS
      : "partial_support";
  const points = activity || template
    ? [
        `הציגו את הפעילות ״${activityName}״ כמיקוד אחד, והדגימו צעד ראשון לפני ניסיון עצמאי.`,
        `רמת תיווך: ${SESSION_SCAFFOLDING_LEVELS[supportKey]}.`,
        "אם נדרש, צמצמו את מספר השלבים והוסיפו רמז; אם הפעילות מתאימה, הרחיבו בהדרגה תוך שמירה על אותו מיקוד.",
        "אפשרו הפסקה או דרך תגובה חלופית בהתאם לצורך ולמקצוע.",
      ]
    : [
        `שמרו על המטרה המאושרת כמיקוד יחיד: ${focusDescription}.`,
        "בחרו פעילות רק מתוך תוכנית הטיפול/ההוראה המקצועית המתאימה למטרה; אין להחליף אותה בפעילות מתחום אחר.",
        `רמת תיווך: ${SESSION_SCAFFOLDING_LEVELS[supportKey]}; התאימו אותה לפי התקדמות מתועדת ושיקול דעת מקצועי.`,
        "בדקו התאמה ובטיחות לפני הפעילות, ושנו או עצרו לפי הצורך.",
      ];
  const materials = Array.isArray(activity?.materials)
    ? activity.materials.filter((value: unknown) => typeof value === "string").slice(0, 8)
    : [];
  const worksheet = selectedVisual && template && visualSpec
    ? {
        worksheet: selectedVisual,
        templateTitle: professionModule.templateTitles?.[selectedVisual.templateId] || template.title,
        skill: selectedVisual.skill,
        instructions: professionModule.templateInstructions?.[selectedVisual.templateId] || template.instructions,
        professionLabel: professionModule.label,
        visualSpec,
      }
    : undefined;

  return createSessionPreparationDocx({
    guide: {
      professionLabel: professionModule.label,
      ageBand: template?.ageRange || ageBand(resolvedAge),
      goalDescription: focusDescription,
      goalOrigin: approvedGoal ? "approved_goal" : "profession_library",
      activityName,
      points,
      materials,
      childNameToRedact: typeof child.name === "string" ? child.name : undefined,
    },
    worksheet,
  });
}

async function getPreparation(
  supabase: ReturnType<typeof callerClient>,
  userId: string,
  id: string,
): Promise<{ data: Record<string, any> | null; error: unknown }> {
  const result = await supabase
    .from("session_preparations")
    .select("*")
    .eq("id", id)
    .eq("therapist_id", userId)
    .maybeSingle();
  return { data: result.data, error: result.error };
}

function sendDocx(res: Response, docx: Buffer) {
  res.setHeader("Content-Type", DOCX_MIME);
  res.setHeader("Content-Disposition", 'attachment; filename="STEPUP-session-preparation.docx"');
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).send(docx);
}

router.post("/session-preparations/:id/docx", async (req, res): Promise<void> => {
  const id = req.params.id;
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) {
    res.status(400).json({ error: "מזהה ההכנה אינו תקין" });
    return;
  }
  const authHeader = profileHeaders(req, res);
  if (!authHeader) return;
  let userId = "";
  let childId = "";
  let reservation: WorksheetQuotaReservation | null = null;
  try {
    const auth = await authenticate(authHeader, res);
    if (!auth) return;
    userId = auth.user.id;
    const { data: preparation, error } = await getPreparation(auth.supabase, userId, id);
    if (error) {
      req.log?.warn({ code: "session_preparation_docx_lookup_failed" }, "Preparation document lookup failed");
      res.status(503).json({ error: "לא ניתן לטעון כרגע את ההכנה. אפשר לנסות שוב." });
      return;
    }
    if (!preparation) {
      res.status(404).json({ error: "ההכנה אינה זמינה בחשבון הזה" });
      return;
    }
    childId = preparation.child_id;
    reservation = await reserveQuota(req, res, userId, childId);
    if (!reservation) return;
    const docx = await buildPreparationDocx(auth.supabase, userId, preparation);
    sendDocx(res, docx);
    reservation = null;
  } catch (error) {
    await releaseQuota(req, userId, childId, reservation);
    req.log?.error({ code: "session_preparation_docx_failed" }, "Preparation document generation failed");
    res.status(422).json({
      error: error instanceof Error ? error.message : "לא ניתן להפיק את מסמך ההכנה כרגע.",
    });
  }
});

router.post("/session-preparations/:id/docx/email", async (req, res): Promise<void> => {
  const id = req.params.id;
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) {
    res.status(400).json({ error: "מזהה ההכנה אינו תקין" });
    return;
  }
  const authHeader = profileHeaders(req, res);
  if (!authHeader) return;
  let userId = "";
  let childId = "";
  let reservation: WorksheetQuotaReservation | null = null;
  let supabase: ReturnType<typeof callerClient> | null = null;
  let preparation: Record<string, any> | null = null;
  let tokenHash = "";
  try {
    const auth = await authenticate(authHeader, res);
    if (!auth) return;
    supabase = auth.supabase;
    userId = auth.user.id;
    if (!(auth.user.email_confirmed_at || auth.user.confirmed_at) || !auth.user.email) {
      res.status(403).json({ error: "יש לאמת את כתובת המייל בחשבון לפני השליחה" });
      return;
    }
    if (isEmailDeliveryDisabled() || !process.env.MAIL_FROM) {
      res.status(503).json({ error: "שליחת מייל אינה זמינה כרגע. אפשר להוריד את קובץ ה-Word." });
      return;
    }
    const lookup = await getPreparation(supabase, userId, id);
    if (lookup.error) {
      res.status(503).json({ error: "לא ניתן לטעון כרגע את ההכנה. אפשר לנסות שוב." });
      return;
    }
    if (!lookup.data) {
      res.status(404).json({ error: "ההכנה אינה זמינה בחשבון הזה" });
      return;
    }
    preparation = lookup.data;
    childId = preparation.child_id;
    reservation = await reserveQuota(req, res, userId, childId);
    if (!reservation) return;
    // Generate once before email delivery so the therapist never gets a valid
    // link to an export that cannot currently be rebuilt.
    await buildPreparationDocx(supabase, userId, preparation);

    const token = randomBytes(32).toString("base64url");
    tokenHash = hashDeliveryToken(token);
    const metadata = safeObject(preparation.generation_metadata);
    const delivery = {
      token_hash: tokenHash,
      issued_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + DELIVERY_TTL_MS).toISOString(),
      redeemed_at: null,
    };
    const updated = await supabase
      .from("session_preparations")
      .update({
        generation_metadata: { ...metadata, [DELIVERY_KEY]: delivery },
      })
      .eq("id", preparation.id)
      .eq("therapist_id", userId)
      .select("id")
      .maybeSingle();
    if (updated.error || !updated.data) {
      throw new Error("לא ניתן ליצור כרגע קישור מאובטח למסמך");
    }
    preparation.generation_metadata = { ...metadata, [DELIVERY_KEY]: delivery };

    const email = buildEmail(token);
    const response = await sendEmailViaProvider({
      method: "POST",
      headers: { "Idempotency-Key": `session-preparation-docx/${userId}/${preparation.id}/${tokenHash.slice(0, 24)}` },
      body: {
        from: process.env.MAIL_FROM,
        to: [auth.user.email],
        subject: email.subject,
        text: email.text,
        html: email.html,
      },
    });
    if (!response.ok) {
      throw new Error("שליחת הקישור נכשלה. אפשר לנסות שוב או להוריד את הקובץ.");
    }
    res.status(200).json({ success: true });
    reservation = null;
  } catch (error) {
    if (supabase && preparation && tokenHash) {
      const metadata = safeObject(preparation.generation_metadata);
      const delivery = safeObject(metadata[DELIVERY_KEY]);
      if (delivery.token_hash === tokenHash) {
        await supabase
          .from("session_preparations")
          .update({ generation_metadata: { ...metadata, [DELIVERY_KEY]: null } })
          .eq("id", preparation.id)
          .eq("therapist_id", userId)
          .contains("generation_metadata", { [DELIVERY_KEY]: { token_hash: tokenHash } });
      }
    }
    await releaseQuota(req, userId, childId, reservation);
    req.log?.error({ code: "session_preparation_docx_email_failed" }, "Preparation document email failed");
    res.status(502).json({
      error:
        error instanceof Error && /[\u0590-\u05FF]/.test(error.message)
          ? error.message
          : "לא ניתן לשלוח כרגע את קישור המסמך.",
    });
  }
});

router.post("/session-preparation-docx/redeem", async (req, res): Promise<void> => {
  const parsed = RedeemSessionPreparationDocxBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "קישור המסמך אינו תקין" });
    return;
  }
  const authHeader = profileHeaders(req, res);
  if (!authHeader) return;
  try {
    const auth = await authenticate(authHeader, res);
    if (!auth) return;
    const tokenHash = hashDeliveryToken(parsed.data.token);
    const { data: preparation, error } = await auth.supabase
      .from("session_preparations")
      .select("*")
      .eq("therapist_id", auth.user.id)
      .contains("generation_metadata", { [DELIVERY_KEY]: { token_hash: tokenHash } })
      .maybeSingle();
    if (error) {
      res.status(503).json({ error: "לא ניתן לבדוק כרגע את הקישור המאובטח" });
      return;
    }
    const metadata = safeObject(preparation?.generation_metadata);
    const delivery = safeObject(metadata[DELIVERY_KEY]);
    const expiresAt = Date.parse(String(delivery.expires_at || ""));
    if (
      !preparation ||
      delivery.token_hash !== tokenHash ||
      delivery.redeemed_at ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= Date.now()
    ) {
      res.status(410).json({ error: "הקישור אינו תקף או שפג תוקפו. בקשו שליחה חדשה." });
      return;
    }
    const docx = await buildPreparationDocx(auth.supabase, auth.user.id, preparation);
    const consumed = await auth.supabase
      .from("session_preparations")
      .update({
        generation_metadata: {
          ...metadata,
          [DELIVERY_KEY]: { ...delivery, redeemed_at: new Date().toISOString() },
        },
      })
      .eq("id", preparation.id)
      .eq("therapist_id", auth.user.id)
      .contains("generation_metadata", {
        [DELIVERY_KEY]: { token_hash: tokenHash, redeemed_at: null },
      })
      .select("id")
      .maybeSingle();
    if (consumed.error || !consumed.data) {
      res.status(410).json({ error: "הקישור כבר נוצל. בקשו שליחה חדשה אם צריך עותק נוסף." });
      return;
    }
    sendDocx(res, docx);
  } catch (error) {
    req.log?.error({ code: "session_preparation_docx_redeem_failed" }, "Preparation document redemption failed");
    res.status(422).json({
      error: error instanceof Error ? error.message : "לא ניתן לפתוח את המסמך המאובטח",
    });
  }
});

export default router;
