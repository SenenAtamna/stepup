import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { checkSubscriptionAccess } from "../lib/subscription";
import { normalizeAutismWording, normalizeDiagnosisForDisplay } from "../lib/diagnosis";

const router: IRouter = Router();

// Escape user/AI-controlled values before interpolating them into HTML to
// prevent stored/reflected XSS in the rendered PDF preview window. The
// privacy tokens ([PATIENT_NAME], [PATIENT_ID]) contain no HTML-special
// characters, so they survive escaping and are still restored client-side.
function esc(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizePdfData(data: any): any {
  const normalized = normalizeAutismWording(data || {});
  if (normalized && typeof normalized === "object") {
    normalized.diagnosis = normalizeDiagnosisForDisplay(normalized.diagnosis);
  }
  return normalized;
}

// HTML report templates (ported from the former Supabase `generate-pdf` Edge Function).
const templates: Record<string, (data: any) => string> = {
  iep: (data) => {
    // Render a goal that may be a legacy string or the current structured
    // object ({ category, description, indicators[], strategies[] }). Older
    // IEPs only stored plain strings, so keep that path working.
    const renderGoal = (g: any, idx: number) => {
      if (typeof g === "string") {
        return `<li style="margin-bottom: 6px;">${esc(g)}</li>`;
      }
      const indicators =
        Array.isArray(g.indicators) && g.indicators.length > 0
          ? `<div style="font-size: 13px; color: #64748b; margin-top: 4px;"><strong>אינדיקטורים:</strong> ${esc(g.indicators.join(", "))}</div>`
          : "";
      const strategies =
        Array.isArray(g.strategies) && g.strategies.length > 0
          ? `<div style="font-size: 13px; color: #64748b; margin-top: 4px;"><strong>אסטרטגיות:</strong> ${esc(g.strategies.join(", "))}</div>`
          : "";
      return `
        <div style="background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; margin-bottom: 10px;">
          <div style="margin-bottom: 6px;">
            <span style="font-size: 12px; font-weight: bold; background: #eff6ff; color: #2563eb; padding: 2px 10px; border-radius: 999px;">מטרה ${idx + 1}</span>
            ${g.category ? `<span style="font-size: 12px; color: #94a3b8; margin-right: 8px;">${esc(g.category)}</span>` : ""}
          </div>
          <div style="font-size: 15px; font-weight: 600; color: #1e293b;">${esc(g.description || "")}</div>
          ${indicators}
          ${strategies}
        </div>`;
    };

    const renderList = (items: any) =>
      `<ul style="margin: 8px 0; padding-right: 20px; color: #334155;">${(items || [])
        .map((r: string) => `<li style="margin-bottom: 4px;">${esc(r)}</li>`)
        .join("")}</ul>`;

    const goals = Array.isArray(data.goals) ? data.goals : [];
    const recommendations = Array.isArray(data.recommendations)
      ? data.recommendations
      : [];
    const parentRecommendations = Array.isArray(data.parent_recommendations)
      ? data.parent_recommendations
      : [];
    const strengthsAndSuccesses = Array.isArray(data.strengths_and_successes)
      ? data.strengths_and_successes.filter(
          (item: unknown) => typeof item === "string" && item.trim(),
        )
      : [];

    return `
    <div dir="rtl" style="font-family: sans-serif; padding: 40px; color: #1e293b;">
      <h1 style="color: #1e293b; border-bottom: 2px solid #3b82f6; padding-bottom: 10px;">תוכנית לימודים אישית (תל"א) - ${esc(data.childName)}</h1>
      ${
        data.school_year
          ? `<p style="color: #64748b; font-weight: 600; margin-top: 8px;">שנת לימודים: ${esc(data.school_year)}</p>`
          : ""
      }
      <div style="margin-top: 20px; background: #f8fafc; padding: 20px; border-radius: 10px;">
        <h3 style="margin-top: 0;">פרטי המטופל</h3>
        <p>שם: ${esc(data.childName)}</p>
        ${data.age ? `<p>גיל: ${esc(data.age)}</p>` : ""}
        ${data.diagnosis ? `<p>אבחנה: ${esc(data.diagnosis)}</p>` : ""}
      </div>
      ${
        data.summary
          ? `<div style="margin-top: 30px;">
        <h3>רקע ותקציר</h3>
        <p style="line-height: 1.6; color: #334155;">${esc(data.summary)}</p>
      </div>`
          : ""
      }
      ${
        strengthsAndSuccesses.length > 0
          ? `<div style="margin-top: 24px; background: #f0fdf4; border-right: 4px solid #22c55e; padding: 18px 20px; border-radius: 10px;">
        <h3 style="margin-top: 0; color: #166534;">חוזקות, הצלחות ומשאבים תומכים</h3>
        ${renderList(strengthsAndSuccesses)}
      </div>`
          : ""
      }
      ${
        data.present_level
          ? `<div style="margin-top: 30px;">
        <h3>תפקוד נוכחי לפי תחומים</h3>
        <p style="line-height: 1.6; color: #334155; white-space: pre-wrap;">${esc(data.present_level)}</p>
      </div>`
          : ""
      }
      <div style="margin-top: 30px;">
        <h3>מטרות שנתיות</h3>
        ${goals.map((g: any, i: number) => renderGoal(g, i)).join("")}
      </div>
      ${
        recommendations.length > 0
          ? `<div style="margin-top: 30px;">
        <h3>המלצות מקצועיות</h3>
        ${renderList(recommendations)}
      </div>`
          : ""
      }
      ${
        parentRecommendations.length > 0
          ? `<div style="margin-top: 30px;">
        <h3>המלצות להורים/בית</h3>
        ${renderList(parentRecommendations)}
      </div>`
          : ""
      }
    </div>
  `;
  },
  summary: (data) => {
    const strengthsAndSuccesses = Array.isArray(data.strengths_and_successes)
      ? data.strengths_and_successes.filter(
          (item: unknown) => typeof item === "string" && item.trim(),
        )
      : [];
    const summaryAlreadyIncludesStrengths =
      /חוזקות\s+והצלחות|נקודות\s+אור/.test(String(data.summaryText || ""));
    return `
    <div dir="rtl" style="font-family: sans-serif; padding: 40px;">
      <h1 style="color: #1e293b;">סיכום טיפול תקופתי</h1>
      <p>עבור: ${esc(data.childName)}</p>
      ${data.diagnosis ? `<p>אבחנה: ${esc(data.diagnosis)}</p>` : ""}
      <p>תאריך: ${new Date().toLocaleDateString("he-IL")}</p>
      <div style="margin-top: 20px;">
        <h3>תמצית המפגשים</h3>
        <p style="white-space: pre-wrap;">${esc(data.summaryText)}</p>
      </div>
      ${
        strengthsAndSuccesses.length > 0 && !summaryAlreadyIncludesStrengths
          ? `<div style="margin-top: 20px; background: #f0fdf4; border-right: 4px solid #22c55e; padding: 18px 20px; border-radius: 10px;">
        <h3 style="color: #166534; margin-top: 0;">חוזקות והצלחות</h3>
        <ul>${strengthsAndSuccesses.map((item: string) => `<li>${esc(item)}</li>`).join("")}</ul>
      </div>`
          : ""
      }
    </div>
  `;
  },
  parent_snapshot: (data) => {
    const strengths = Array.isArray(data.strengths_and_successes)
      ? data.strengths_and_successes
          .filter((item: unknown) => typeof item === "string" && item.trim())
          .join(" • ")
      : typeof data.strengths === "string"
        ? data.strengths.trim()
        : "";
    const homeTip = typeof data.homeTip === "string" ? data.homeTip.trim() : "";
    const summaryAlreadyIncludesStrengths =
      /חוזקות\s+והצלחות|נקודות\s+אור/.test(String(data.summaryText || ""));
    return `
    <div dir="rtl" style="font-family: sans-serif; padding: 40px; background: #fff; border-radius: 20px;">
      <div style="text-align: center; margin-bottom: 40px;">
        <div style="display: inline-block; background: #3b82f6; color: white; padding: 10px 25px; border-radius: 50px; font-weight: bold; margin-bottom: 15px;">
          עדכון להורים: איך היה בטיפול?
        </div>
        <h1 style="color: #1e293b; margin: 0;">ההתקדמות של ${esc(data.childName)}</h1>
        ${data.diagnosis ? `<p style="color: #64748b;">אבחנה: ${esc(data.diagnosis)}</p>` : ""}
        <p style="color: #64748b;">סיכום תקופתי קצר ומעודד</p>
      </div>

      <div style="background: #f0f9ff; border: 1px solid #bae6fd; padding: 25px; border-radius: 20px; margin-bottom: 30px;">
        <h3 style="color: #0369a1; margin-top: 0;">מה השגנו לאחרונה? 🌟</h3>
        <p style="color: #334155; line-height: 1.6; font-size: 16px;">${esc(data.summaryText)}</p>
      </div>

      ${
        (strengths && !summaryAlreadyIncludesStrengths) || homeTip
          ? `<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 30px;">
        ${
          strengths && !summaryAlreadyIncludesStrengths
            ? `<div style="background: #f0fdf4; border: 1px solid #bbf7d0; padding: 20px; border-radius: 20px;">
          <h4 style="color: #15803d; margin-top: 0;">נקודות אור</h4>
          <p style="font-size: 14px; color: #166534;">${esc(strengths)}</p>
        </div>`
            : ""
        }
        ${
          homeTip
            ? `<div style="background: #fefce8; border: 1px solid #fef08a; padding: 20px; border-radius: 20px;">
          <h4 style="color: #a16207; margin-top: 0;">טיפ קטן לבית</h4>
          <p style="font-size: 14px; color: #854d0e;">${esc(homeTip)}</p>
        </div>`
            : ""
        }
      </div>`
          : ""
      }

      <div style="text-align: center; color: #94a3b8; font-size: 12px; margin-top: 50px; border-top: 1px solid #f1f5f9; padding-top: 20px;">
        מופק באהבה על ידי StepUp - בשיתוף עם המטפל/ת שלך
      </div>
    </div>
  `;
  },
  worksheet: (data) => `
    <div dir="rtl" style="font-family: sans-serif; padding: 40px; border: 1px solid #e2e8f0; border-radius: 10px;">
      <div style="text-align: center; margin-bottom: 30px; border-bottom: 2px solid #3b82f6; padding-bottom: 15px;">
        <h1 style="color: #3b82f6; margin-bottom: 5px;">${esc(data.title)}</h1>
        <p style="color: #64748b; font-size: 14px;">משאב מקצועי באדיבות StepUp</p>
      </div>
      <div style="line-height: 1.6; color: #334155;">
        ${
          // `instructions` is trusted, app-authored rich HTML (hardcoded helper
          // content / static worksheets), not user input, so it is intentionally
          // rendered as raw markup rather than escaped.
          data.instructions ?? ""
        }
      </div>
      <div style="margin-top: 50px; border-top: 1px solid #e2e8f0; padding-top: 10px; font-size: 12px; color: #94a3b8; text-align: center;">
        כל הזכויות שמורות ל-StepUp - פלטפורמה לצוות פרא-רפואי
      </div>
    </div>
  `,
  session_preparation_worksheet: (data) => {
    const prompts = Array.isArray(data.prompts) ? data.prompts : [];
    return `
      <div dir="rtl" style="font-family: sans-serif; padding: 40px; color: #1e293b;">
        <div style="text-align: center; border-bottom: 2px solid #3b82f6; padding-bottom: 16px;">
          <h1 style="color: #2563eb; margin-bottom: 8px;">${esc(data.title || "דף פעילות למפגש")}</h1>
          <p style="color: #64748b;">${esc(data.childName || "")}</p>
        </div>
        ${data.childMessage ? `<p style="font-size: 18px; text-align: center; margin: 28px 0;">${esc(data.childMessage)}</p>` : ""}
        ${data.instructions ? `<div style="background: #eff6ff; padding: 18px; border-radius: 12px; line-height: 1.7; white-space: pre-wrap;">${esc(data.instructions)}</div>` : ""}
        <div style="margin-top: 24px;">
          ${prompts.map((prompt: unknown, index: number) => `
            <div style="border: 1px solid #cbd5e1; border-radius: 10px; padding: 16px; min-height: 90px; margin-bottom: 16px;">
              <strong>${index + 1}. ${esc(prompt)}</strong>
              <div style="border-bottom: 1px dashed #94a3b8; margin-top: 42px;"></div>
            </div>`).join("")}
        </div>
        <p style="color: #94a3b8; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 14px; margin-top: 40px; font-size: 12px;">
          הצעה לפעילות — אפשר להתאים לפי הילד/ה והמפגש
        </p>
      </div>
    `;
  },
  report: (data) => `
    <div dir="rtl" style="font-family: sans-serif; padding: 40px;">
      <h1 style="text-align: center;">דוח התקדמות מקצועי</h1>
      <div style="margin-top: 40px;">
        <h3>ניתוח תפקודי</h3>
        <p>${esc(data.analysis)}</p>
      </div>
    </div>
  `,
};

router.post("/generate-pdf", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const supabaseClient = createClient(
      process.env.VITE_SUPABASE_URL ?? "",
      process.env.VITE_SUPABASE_ANON_KEY ?? "",
      {
        global: { headers: { Authorization: authHeader } },
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );

    const {
      data: { user },
    } = await supabaseClient.auth.getUser();
    if (!user) {
      return res.status(401).json({ error: "Invalid session" });
    }

    // Blocked subscriptions cannot export PDFs. Fails CLOSED (503) when the
    // entitlement cannot be verified.
    const subCheck = await checkSubscriptionAccess(supabaseClient, user.id);
    if (!subCheck.allowed) {
      return res.status(subCheck.status).json(subCheck.payload);
    }

    const { type, data, filename } = req.body || {};
    const templateFunc = templates[type as string] || templates.report;
    const htmlContent = templateFunc(normalizePdfData(data || {}));

    return res.status(200).json({
      message: "PDF content generated successfully",
      type,
      filename,
      htmlPreview: htmlContent,
      status: "success",
    });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
});

export default router;
