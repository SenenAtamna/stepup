import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { checkSubscriptionAccess } from "../lib/subscription";
import { normalizeAutismWording, normalizeDiagnosisForDisplay } from "../lib/diagnosis";
import { normalizeVisualWorksheet } from "../lib/visual-worksheets";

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

const visualShapeSvg = (shape: string) => {
  const shapes: Record<string, string> = {
    circle: '<circle cx="32" cy="32" r="20"/>',
    square: '<rect x="13" y="13" width="38" height="38" rx="3"/>',
    triangle: '<path d="M32 10 55 52H9Z"/>',
    star: '<path d="m32 7 7.4 16 17.5 2-13 12 3.5 17L32 45l-15.4 9 3.5-17-13-12 17.5-2Z"/>',
    heart: '<path d="M32 53 11 32C-1 16 16 4 28 17l4 5 4-5C48 4 65 16 53 32Z"/>',
    flower: '<g><circle cx="32" cy="32" r="8"/><circle cx="32" cy="15" r="8"/><circle cx="49" cy="32" r="8"/><circle cx="32" cy="49" r="8"/><circle cx="15" cy="32" r="8"/></g>',
    sun: '<g><circle cx="32" cy="32" r="13"/><path d="M32 4v10m0 36v10M4 32h10m36 0h10M12 12l7 7m26 26 7 7m0-40-7 7M19 45l-7 7" fill="none"/></g>',
    cloud: '<path d="M15 45h33a10 10 0 0 0 1-20 17 17 0 0 0-32-2 11 11 0 0 0-2 22Z"/>',
    leaf: '<g><path d="M12 49C14 22 31 9 54 10 54 34 43 52 16 53Z"/><path d="m17 49 26-27" fill="none"/></g>',
  };
  return `<svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true" fill="white" stroke="#334155" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${shapes[shape] || shapes.circle}</svg>`;
};

export function renderSafeWorksheetVisual(value: unknown): string {
  const visual = normalizeVisualWorksheet(value);
  if (!visual) return "";
  const levelLabel = { easy: "קל", medium: "בינוני", challenge: "מאתגר" }[visual.difficulty];
  const header = `<div style="border-bottom:2px solid #cbd5e1;padding-bottom:10px;margin:18px 0 12px"><div style="font-size:12px;color:#64748b">${esc(visual.skill)} · רמה ${levelLabel} · גיל ${esc(visual.ageRange)}</div></div>`;
  const sourceFooter = `<p style="font-size:10px;text-align:center;color:#94a3b8">יצירה מקורית של StepUp · לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר</p>`;
  const outlined = 'fill="white" stroke="#334155" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"';

  if (visual.activityType === "coloring") {
    const extraColoring = visual.difficulty === "challenge"
      ? visual.templateId === "coloring-weather"
        ? '<path d="M120 45q12 10 24 0m18 14q12 10 24 0m300 6q12 10 24 0M310 60v90m-32-45h64" fill="none"/>'
        : '<path d="M235 255v-22m-9 9c0-15 18-15 18 0m70 18v-28m-10 12c0-16 20-16 20 0m72 16v-20m-8 8c0-13 16-13 16 0M60 230q20-18 40 0m165 0q20-18 40 0m150 0q20-18 40 0" fill="none"/>'
      : "";
    const art = visual.templateId === "coloring-weather"
      ? `<svg viewBox="0 0 620 290" style="width:100%;max-width:600px"><g ${outlined}><circle cx="310" cy="105" r="54"/><path d="M85 218h160a36 36 0 0 0 3-72 61 61 0 0 0-114-7 40 40 0 0 0-49 79Z"/><path d="M370 222h160a36 36 0 0 0 3-72 61 61 0 0 0-114-7 40 40 0 0 0-49 79Z"/><path d="M310 20v20m0 130v20m-85-85h20m130 0h20m-145-60 15 15m90 90 15 15m0-120-15 15m-90 90-15 15" fill="none"/>${extraColoring}</g></svg>`
      : `<svg viewBox="0 0 620 300" style="width:100%;max-width:600px"><g ${outlined}><path d="M55 260h510" fill="none"/><path d="M118 260V175m-24 25c-2-36 24-47 45-28 4-32 38-34 45 0 22-11 42 9 34 28-4 11-15 17-29 17h-61c-18 0-29-6-34-17Z"/><path d="M364 260V180m0 36c-27-2-35-19-26-34 14-4 25 2 26 14 1-25 19-33 35-25 8 17-3 33-24 35m-11-2c-4 17 3 25 17 30"/><circle cx="470" cy="86" r="34"/><path d="M470 32v14m0 80v14m-54-54h14m80 0h14m-93-39 10 10m58 58 10 10m0-78-10 10m-58 58-10 10" fill="none"/><circle cx="103" cy="89" r="20"/><circle cx="147" cy="74" r="14"/><circle cx="310" cy="70" r="19"/>${extraColoring}</g></svg>`;
    return `${header}<div style="display:flex;justify-content:center;margin:16px 0">${art}</div>${sourceFooter}`;
  }

  if (visual.activityType === "cut-paste") {
    const count = visual.difficulty === "easy" ? 3 : visual.difficulty === "medium" ? 4 : 6;
    const pool = visual.templateId === "cut-paste-pattern" ? ["circle", "triangle"] : ["circle", "square", "triangle", "star", "heart", "flower"];
    const symbols = Array.from({ length: count }, (_, index) => pool[index % pool.length]);
    const boxes = symbols.map((shape, index) => `<div style="height:75px;border:2px dashed #64748b;display:flex;align-items:center;justify-content:center">${visual.templateId === "cut-paste-pattern" && index >= 2 ? '<b style="font-size:24px;color:#64748b">?</b>' : visualShapeSvg(shape)}</div>`).join("");
    const cutPieces = visual.templateId === "cut-paste-pattern"
      ? Array.from({ length: Math.max(1, count - 2) }, (_, index) => pool[(index + 2) % pool.length])
      : [...symbols].reverse();
    const cutouts = cutPieces.map((shape) => `<div style="height:70px;border:1px solid #e2e8f0;display:flex;align-items:center;justify-content:center">${visualShapeSvg(shape)}</div>`).join("");
    return `${header}<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">${boxes}</div><p style="text-align:center;border-top:2px dashed #64748b;padding-top:8px;color:#64748b">גוזרים כאן</p><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">${cutouts}</div>${sourceFooter}`;
  }

  if (visual.activityType === "maze") {
    const size = visual.difficulty === "easy" ? 5 : visual.difficulty === "medium" ? 6 : 7;
    const wallEvery = visual.difficulty === "easy" ? 4 : visual.difficulty === "medium" ? 3 : 2;
    const cells = Array.from({ length: size * size }, (_, index) => {
      const row = Math.floor(index / size);
      const column = index % size;
      const route = row === 0 || column === size - 1;
      const blocked = !route && index % wallEvery === 1;
      const label = index === 0 ? "ה" : index === size * size - 1 ? "ס" : "";
      return `<td style="width:44px;height:44px;text-align:center;background:${blocked ? "#cbd5e1" : "white"};border:2px solid #475569;font-weight:bold">${label}</td>`;
    });
    const rows = Array.from({ length: size }, (_, row) => `<tr>${cells.slice(row * size, (row + 1) * size).join("")}</tr>`).join("");
    return `${header}<p>ה = התחלה · ס = סיום</p><table dir="ltr" style="border-collapse:collapse;margin:12px auto">${rows}</table>${sourceFooter}`;
  }

  if (visual.activityType === "matching") {
    const count = visual.difficulty === "easy" ? 3 : visual.difficulty === "medium" ? 4 : 6;
    const pool = visual.templateId === "matching-objects"
      ? ["sun", "flower", "cloud", "leaf", "heart", "star"]
      : ["circle", "triangle", "square", "star", "heart", "flower"];
    const pairs = pool.slice(0, count);
    const right = [...pairs.slice(2), ...pairs.slice(0, 2)];
    const rows = pairs.map((shape, index) => `<tr><td style="width:120px;height:68px;text-align:center;border:2px solid #cbd5e1">${visualShapeSvg(shape)}</td><td style="width:80px;border-bottom:2px dashed #cbd5e1"></td><td style="width:120px;height:68px;text-align:center;border:2px solid #cbd5e1">${visualShapeSvg(right[index])}</td></tr>`).join("");
    return `${header}<table dir="rtl" style="border-collapse:separate;border-spacing:8px;margin:12px auto">${rows}</table>${sourceFooter}`;
  }

  if (visual.activityType === "tracing") {
    const allPaths = visual.templateId === "tracing-paths"
      ? ["M25 35H125V75H225V35H325V75H425", "M25 75C65 5 105 5 145 75S225 145 265 75 345 5 385 75 425 110 450 50", "M25 55H85V25H145V85H205V25H265V85H325V55H425"]
      : ["M25 55C65 15 105 15 145 55S225 95 265 55 345 15 385 55 425 85 450 45", "M25 30Q75 100 125 30T225 30T325 30T425 30", "M25 75C75 75 75 25 125 25S175 75 225 75 275 25 325 25 375 75 425 75"];
    const count = visual.difficulty === "easy" ? 2 : visual.difficulty === "medium" ? 3 : 4;
    const paths = Array.from({ length: count }, (_, index) => allPaths[index % allPaths.length]);
    const lines = paths.map((path, index) => `<g transform="translate(0 ${index * 4})"><circle cx="13" cy="55" r="8" fill="white" stroke="#334155" stroke-width="2"/><path d="${path}" fill="none" stroke="#64748b" stroke-width="4" stroke-dasharray="3 8" stroke-linecap="round"/><path d="M448 48l10 7-10 7" fill="none" stroke="#334155" stroke-width="3"/></g>`).join("");
    return `${header}<svg viewBox="0 0 475 ${Math.max(115, count * 40)}" style="width:100%;max-width:600px">${lines}</svg>${sourceFooter}`;
  }
  return "";
}

export function renderSessionPreparationWorksheetPdf(data: any): string {
  const prompts = Array.isArray(data.prompts) ? data.prompts : [];
  const visual = renderSafeWorksheetVisual(data.visual);
  return `
    <div dir="rtl" style="font-family: sans-serif; padding: 40px; color: #1e293b;">
      <div style="text-align: center; border-bottom: 2px solid #3b82f6; padding-bottom: 16px;">
        <h1 style="color: #2563eb; margin-bottom: 8px;">${esc(data.title || "דף פעילות למפגש")}</h1>
        <p style="color: #64748b;">${esc(data.childName || "")}</p>
      </div>
      ${data.childMessage ? `<p style="font-size: 18px; text-align: center; margin: 28px 0;">${esc(data.childMessage)}</p>` : ""}
      ${data.instructions ? `<div style="background: #eff6ff; padding: 18px; border-radius: 12px; line-height: 1.7; white-space: pre-wrap;">${esc(data.instructions)}</div>` : ""}
      ${visual}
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
  session_preparation_worksheet: renderSessionPreparationWorksheetPdf,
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
