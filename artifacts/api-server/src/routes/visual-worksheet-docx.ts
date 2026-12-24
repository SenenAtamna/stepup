import { Router, type IRouter, type Request, type Response } from "express";
import {
  DownloadStandaloneVisualWorksheetDocxBody,
  EmailStandaloneVisualWorksheetDocxBody,
} from "@workspace/api-zod";
import { randomUUID } from "node:crypto";
import { buildEmailBrandHeader, buildEmailDocument } from "../lib/email-brand";
import { isEmailDeliveryDisabled, sendEmailViaProvider } from "../lib/email-delivery";
import { appendCompactPwaReminderEmailText } from "../lib/pwa-install-guide-email";
import { shouldIncludePwaReminderForUser } from "../lib/pwa-install-reminder";
import { checkSubscriptionAccess } from "../lib/subscription";
import { authenticate, ensureCanDocumentChild, isOrganizationProfileComplete } from "./school-clinic";
import {
  createStandaloneWorksheetDocx,
} from "../lib/visual-worksheet-docx";
import { hasCompleteWorksheetProfile } from "../lib/worksheet-profile";
import {
  getAuthenticatedContext,
  requireAuth,
} from "../middleware/auth";
import {
  VISUAL_WORKSHEET_CATALOG,
  type SafeVisualWorksheet,
} from "../lib/visual-worksheets";
import {
  buildWorksheetImageSpec,
  getWorksheetProfessionModule,
  resolveWorksheetProfession,
} from "@workspace/stepup-catalog/worksheet-professions";
import {
  WORKSHEET_DAILY_LIMIT,
  WorksheetQuotaExceededError,
  WorksheetQuotaUnavailableError,
  worksheetQuota,
  type WorksheetQuotaReservation,
} from "../lib/worksheet-usage-quota";

const router: IRouter = Router();
router.use("/visual-worksheets", requireAuth);
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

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

function emailHtml(
  templateTitle: string,
  interestLabel?: string,
  includePwaReminder = false,
): string {
  const safeTitle = templateTitle.replace(/[<>&"]/g, (character) => ({
    "<": "&lt;",
    ">": "&gt;",
    "&": "&amp;",
    "\"": "&quot;",
  })[character] ?? character);
  return buildEmailDocument(`
    ${buildEmailBrandHeader()}
    <h1 style="margin:0 0 16px;font-size:22px;line-height:1.4;color:#172033;">דף העבודה שלך מוכן להדפסה</h1>
    <p style="margin:0 0 12px;">מצורף דף העבודה ״${safeTitle}״ בפורמט Word.${interestLabel ? ` נושא הפעילות: ${interestLabel}.` : ""}</p>
    <p style="margin:0;color:#475569;font-size:14px;">הקובץ כולל פעילות חזותית כללית בלבד, ללא שם תלמיד/ה או מידע מתוך תיק.</p>
    <p style="margin:24px 0 0;color:#475569;">בברכה,<br>צוות STEPUP</p>
  `, { includePwaReminder });
}

async function reserveWorksheetQuota(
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
      { code: "worksheet_quota_check_failed" },
      "Standalone worksheet quota could not be checked",
    );
    res.status(503).json({ error: "לא ניתן לבדוק כרגע את מכסת דפי העבודה. אפשר לנסות שוב." });
    return null;
  }
}

async function releaseWorksheetQuota(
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
      { code: "worksheet_quota_release_failed" },
      "Standalone worksheet quota reservation could not be released",
    );
  }
}

router.post("/visual-worksheets/docx", async (req, res): Promise<void> => {
  const allowedInputKeys = new Set(["childId", "scope", "templateId", "difficulty", "goalId", "themeInterest"]);
  if (
    !req.body ||
    typeof req.body !== "object" ||
    Array.isArray(req.body) ||
    Object.keys(req.body).some((key) => !allowedInputKeys.has(key))
  ) {
    res.status(400).json({ error: "יש לבחור תיק, תבנית, רמת קושי ואפשרות תחום עניין בלבד" });
    return;
  }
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

  let userId = "";
  let reservation: WorksheetQuotaReservation | null = null;
  try {
    const scope = parsed.data.scope ?? "private";
    let child: any;
    let profession: string | null = null;
    if (scope === "organization") {
      const organizationAuth = await authenticate(req, res);
      if (!organizationAuth) return;
      if (req.get("x-organization-id") !== organizationAuth.organizationId) {
        res.status(403).json({ error: "יש לבחור את הארגון המתאים לפני יצירת דף העבודה." });
        return;
      }
      const subscription = await checkSubscriptionAccess(organizationAuth.caller, organizationAuth.user.id);
      if (!subscription.allowed) {
        res.status(subscription.status).json(subscription.payload);
        return;
      }
      if (!organizationAuth.organizationId || !(await ensureCanDocumentChild(organizationAuth, parsed.data.childId))) {
        res.status(403).json({ error: "אין הרשאה ליצור דף עבודה בתיק הארגוני הזה." });
        return;
      }
      const { data: organizationChild, error: childError } = await organizationAuth.admin
        .from("school_clinic_children")
        .select("id, organization_id, age")
        .eq("id", parsed.data.childId)
        .eq("organization_id", organizationAuth.organizationId)
        .maybeSingle();
      if (childError) {
        req.log?.warn({ code: "worksheet_child_lookup_failed" }, "Standalone worksheet access lookup failed");
        res.status(503).json({ error: "לא ניתן לבדוק כרגע את הגישה לתיק. אפשר לנסות שוב." });
        return;
      }
      if (!organizationChild) {
        res.status(404).json({ error: "התיק אינו זמין בהרשאות הנוכחיות" });
        return;
      }
      const { data: childProfile, error: profileError } = await organizationAuth.admin
        .from("school_clinic_child_profiles")
        .select("profession, content")
        .eq("organization_id", organizationAuth.organizationId)
        .eq("child_id", parsed.data.childId)
        .eq("therapist_id", organizationAuth.user.id)
        .maybeSingle();
      if (profileError) {
        res.status(503).json({ error: "לא ניתן לטעון כרגע את הפרופיל המקצועי של התיק." });
        return;
      }
      if (!childProfile || !isOrganizationProfileComplete(childProfile.content, childProfile.profession)) {
        res.status(422).json({ error: "כדי ליצור דף עבודה יש להשלים פרופיל מקצועי ופרטי תפקוד בתיק הארגוני." });
        return;
      }
      if (resolveWorksheetProfession(childProfile.profession) !== resolveWorksheetProfession(organizationAuth.profile.profession)) {
        res.status(403).json({ error: "ניתן ליצור דף עבודה רק לפי הפרופיל המקצועי שלך." });
        return;
      }
      child = organizationChild;
      profession = String(childProfile.profession || "");
      userId = organizationAuth.user.id;
    } else {
      const { caller: privateDb, user } = getAuthenticatedContext(req);
      userId = user.id;
      const subscription = await checkSubscriptionAccess(privateDb, user.id);
      if (!subscription.allowed) {
        res.status(subscription.status).json(subscription.payload);
        return;
      }
      // This is intentionally a read-only, RLS-scoped lookup. Do not select the
      // child's name or profile/clinical narrative for artwork generation.
      const { data: privateChild, error: childError } = await privateDb
        .from("children")
        .select("id, age, sensory_status, sensory_notes, motor_gross_status, motor_gross_notes, motor_fine_status, motor_fine_notes, social_status, social_notes, cognitive_status, cognitive_notes, adl_status, adl_notes")
        .eq("id", parsed.data.childId)
        .maybeSingle();
      if (childError) {
        req.log?.warn({ code: "worksheet_child_lookup_failed" }, "Standalone worksheet access lookup failed");
        res.status(503).json({ error: "לא ניתן לבדוק כרגע את הגישה לתיק. אפשר לנסות שוב." });
        return;
      }
      if (!privateChild) {
        res.status(404).json({ error: "התיק אינו זמין בהרשאות הנוכחיות" });
        return;
      }
      const { data: privateProfile } = await privateDb
        .from("profiles")
        .select("profession")
        .eq("id", user.id)
        .maybeSingle();
      child = privateChild;
      profession = privateProfile?.profession ?? null;
      if (!hasCompleteWorksheetProfile(
        privateChild as Record<string, unknown>,
        typeof profession === "string" ? profession : undefined,
      )) {
        res.status(422).json({
          error: "כדי ליצור דף עבודה יש להשלים גיל ומענה או הערה בכל תחום שנבחר בפרופיל.",
        });
        return;
      }
    }

    const professionModule = getWorksheetProfessionModule(profession);
    const professionKey = resolveWorksheetProfession(profession);
    if (!professionModule || !professionKey || professionModule.implementation !== "implemented") {
      res.status(422).json({ error: "דפי עבודה מותאמים למקצוע זה עדיין אינם זמינים. לא נשתמש בתבנית של מקצוע אחר." });
      return;
    }

    const template =
      VISUAL_WORKSHEET_CATALOG[parsed.data.templateId as keyof typeof VISUAL_WORKSHEET_CATALOG];
    if (!template) {
      res.status(422).json({ error: "התבנית שנבחרה אינה זמינה" });
      return;
    }
    if (!professionModule.templateIds.includes(parsed.data.templateId)) {
      res.status(422).json({ error: "לא נשתמש בתבנית של מקצוע אחר. יש לבחור פעילות המותאמת למקצוע." });
      return;
    }
    if (!templateMatchesAge(parsed.data.templateId, Number(child.age))) {
      res.status(422).json({ error: "התבנית שנבחרה אינה מתאימה לטווח הגיל של התיק" });
      return;
    }

    const worksheet: SafeVisualWorksheet = {
      templateId: parsed.data.templateId as SafeVisualWorksheet["templateId"],
      activityType: template.activityType,
      skill: professionModule.templateSkills?.[parsed.data.templateId] || template.skill,
      difficulty: parsed.data.difficulty,
      ageRange: template.ageRange,
    };
    const interestLabel = parsed.data.themeInterest
      ? professionModule.interestThemes[parsed.data.themeInterest]?.label
      : undefined;
    const visualSpec = buildWorksheetImageSpec({
      profession: professionKey,
      templateId: parsed.data.templateId,
      difficulty: parsed.data.difficulty,
      ...(parsed.data.themeInterest ? { interestId: parsed.data.themeInterest } : {}),
    });
    if (!visualSpec) {
      res.status(422).json({ error: "לא ניתן לבנות מפרט חזותי בטוח לבחירה הזאת." });
      return;
    }
    reservation = await reserveWorksheetQuota(req, res, userId, child.id);
    if (!reservation) return;
    const docx = await createStandaloneWorksheetDocx({
      worksheet,
      templateTitle: professionModule.templateTitles?.[parsed.data.templateId],
      skill: professionModule.templateSkills?.[parsed.data.templateId],
      // Use only curated instructions. Arbitrary request text or clinical goal
      // descriptions must never be copied into a child-facing worksheet.
      instructions: professionModule.templateInstructions?.[parsed.data.templateId] || template.instructions,
      goalDescription: undefined,
      professionLabel: safeLabel(professionModule.label),
      interestLabel,
      visualSpec,
    });

    const filename = `דף-עבודה-${parsed.data.templateId}.docx`;
    res.setHeader("Content-Type", DOCX_MIME);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    );
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.status(200).send(docx);
    reservation = null;
  } catch (error) {
    await releaseWorksheetQuota(req, userId, parsed.data.childId, reservation);
    if (error instanceof WorksheetQuotaUnavailableError) {
      req.log?.warn({ code: "worksheet_quota_check_failed" }, "Standalone worksheet quota is unavailable");
      res.status(503).json({ error: "לא ניתן לבדוק כרגע את מכסת דפי העבודה. אפשר לנסות שוב." });
      return;
    }
    req.log?.error({ code: "worksheet_docx_generation_failed" }, "Standalone worksheet DOCX generation failed");
    res.status(500).json({ error: "לא ניתן ליצור את קובץ ה-Word כרגע. אפשר לנסות שוב." });
  }
});

router.post("/visual-worksheets/email", async (req, res): Promise<void> => {
  const allowedInputKeys = new Set(["childId", "templateId", "difficulty", "themeInterest"]);
  if (
    !req.body ||
    typeof req.body !== "object" ||
    Array.isArray(req.body) ||
    Object.keys(req.body).some((key) => !allowedInputKeys.has(key))
  ) {
      res.status(400).json({ error: "יש לבחור תיק, תבנית ורמת קושי בלבד" });
    return;
  }

  const parsed = EmailStandaloneVisualWorksheetDocxBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "בחירת דף העבודה אינה תקינה" });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader) {
    res.status(401).json({ error: "יש להתחבר כדי לשלוח דף עבודה למייל" });
    return;
  }

  let userId = "";
  let reservation: WorksheetQuotaReservation | null = null;
  try {
    const { caller: supabase, user } = getAuthenticatedContext(req);
    userId = user.id;

    if (!(user.email_confirmed_at || user.confirmed_at) || !user.email) {
      res.status(403).json({ error: "יש לאמת את כתובת המייל בחשבון לפני השליחה" });
      return;
    }

    const subscription = await checkSubscriptionAccess(supabase, user.id);
    if (!subscription.allowed) {
      res.status(subscription.status).json(subscription.payload);
      return;
    }

    // This lookup is RLS-scoped and selects no name or clinical narrative.
    const { data: child, error: childError } = await supabase
      .from("children")
    .select("id, age, sensory_status, sensory_notes, motor_gross_status, motor_gross_notes, motor_fine_status, motor_fine_notes, social_status, social_notes, cognitive_status, cognitive_notes, adl_status, adl_notes")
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
    if (isEmailDeliveryDisabled() || !process.env.MAIL_FROM) {
      res.status(503).json({ error: "שליחת מייל אינה זמינה כרגע. אפשר להוריד את קובץ ה-Word." });
      return;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("profession")
      .eq("id", user.id)
      .maybeSingle();
    const professionModule = getWorksheetProfessionModule(profile?.profession);
    const professionKey = resolveWorksheetProfession(profile?.profession);
    if (!hasCompleteWorksheetProfile(
      child as Record<string, unknown>,
      typeof profile?.profession === "string" ? profile.profession : undefined,
    )) {
      res.status(422).json({
        error: "כדי ליצור דף עבודה יש להשלים גיל ומענה או הערה בכל תחום שנבחר בפרופיל.",
      });
      return;
    }
    if (!professionModule || !professionKey || professionModule.implementation !== "implemented") {
      res.status(422).json({ error: "דפי עבודה מותאמים למקצוע זה עדיין אינם זמינים." });
      return;
    }

    const template = VISUAL_WORKSHEET_CATALOG[parsed.data.templateId as keyof typeof VISUAL_WORKSHEET_CATALOG];
    if (!template || !professionModule.templateIds.includes(parsed.data.templateId)) {
      res.status(400).json({ error: "התבנית שנבחרה אינה זמינה" });
      return;
    }
    if (!templateMatchesAge(parsed.data.templateId, Number(child.age))) {
      res.status(422).json({ error: "התבנית שנבחרה אינה מתאימה לטווח הגיל של התיק" });
      return;
    }
    const visualSpec = buildWorksheetImageSpec({
      profession: professionKey,
      templateId: parsed.data.templateId,
      difficulty: parsed.data.difficulty,
      ...(parsed.data.themeInterest ? { interestId: parsed.data.themeInterest } : {}),
    });
    if (!visualSpec) {
      res.status(422).json({ error: "לא ניתן לבנות מפרט חזותי בטוח לבחירה הזאת." });
      return;
    }
    reservation = await reserveWorksheetQuota(req, res, user.id, child.id);
    if (!reservation) return;
    const worksheet: SafeVisualWorksheet = {
      templateId: parsed.data.templateId as SafeVisualWorksheet["templateId"],
      activityType: template.activityType,
      skill: professionModule.templateSkills?.[parsed.data.templateId] || template.skill,
      difficulty: parsed.data.difficulty,
      ageRange: template.ageRange,
    };

    // The email variant intentionally receives no child or goal data. Curated
    // profession-specific instructions are static module data, never profile text.
    const interestLabel = parsed.data.themeInterest
      ? professionModule.interestThemes[parsed.data.themeInterest]?.label
      : undefined;
    const docx = await createStandaloneWorksheetDocx({
      worksheet,
      templateTitle: professionModule.templateTitles?.[parsed.data.templateId],
      skill: professionModule.templateSkills?.[parsed.data.templateId],
      instructions: professionModule.templateInstructions?.[parsed.data.templateId],
      interestLabel,
      visualSpec,
    });
    const templateTitle = professionModule.templateTitles?.[parsed.data.templateId] || template.title;
    const filename = `STEPUP-worksheet-${worksheet.templateId}.docx`;
    const includePwaReminder = await shouldIncludePwaReminderForUser(user.id);
    const requestId =
      typeof req.get("Idempotency-Key") === "string" &&
      /^[A-Za-z0-9._:-]{8,120}$/.test(req.get("Idempotency-Key")!)
        ? req.get("Idempotency-Key")!
        : randomUUID();
    const response = await sendEmailViaProvider({
      method: "POST",
      headers: { "Idempotency-Key": `visual-worksheet/${user.id}/${requestId}` },
      body: {
        from: process.env.MAIL_FROM,
        to: [user.email],
        subject: `דף עבודה להדפסה · STEPUP — ${templateTitle}`,
        text: appendCompactPwaReminderEmailText(
          `שלום,\n\nמצורף דף העבודה ״${templateTitle}״ בפורמט Word.\nהקובץ כולל פעילות חזותית כללית בלבד, ללא שם תלמיד/ה או מידע מתוך תיק.\n\nבברכה,\nצוות STEPUP`,
          includePwaReminder,
        ),
        html: emailHtml(templateTitle, interestLabel, includePwaReminder),
        attachments: [{
          filename,
          content: docx.toString("base64"),
          content_type: DOCX_MIME,
        }],
      },
    });

    if (!response.ok) {
      await releaseWorksheetQuota(req, user.id, child.id, reservation);
      reservation = null;
      req.log?.warn(
        { providerStatus: response.status },
        "Standalone visual worksheet email was rejected by provider",
      );
      res.status(502).json({ error: "שליחת דף העבודה נכשלה. אפשר לנסות שוב או להוריד את הקובץ." });
      return;
    }

    res.status(200).json({ success: true });
    reservation = null;
  } catch {
    await releaseWorksheetQuota(req, userId, parsed.data.childId, reservation);
    req.log?.error(
      { code: "worksheet_email_delivery_failed" },
      "Standalone visual worksheet email failed",
    );
    res.status(500).json({ error: "לא ניתן לשלוח את דף העבודה כרגע. אפשר להוריד את הקובץ." });
  }
});

export default router;
