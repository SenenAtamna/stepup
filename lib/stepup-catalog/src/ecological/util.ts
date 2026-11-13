import type { EcoAnswers, EcoContext, EcoContribution, EcoQuestionnaire } from "../ecological-types";
import { ECO_QUESTIONNAIRES } from "../ecological-questionnaires.generated";

export const PERIODS = [
  { id: "beginning", label: "תחילת שנה" },
  { id: "mid", label: "אמצע שנה" },
  { id: "end", label: "סוף שנה" },
] as const;

export const MAX_SHORT = 500;
export const MAX_LONG = 4000;
export const MAX_GOALS = 200;

export function periodLabel(id: string) {
  return PERIODS.find((p) => p.id === id)?.label || id;
}

export function defaultTerm(date = new Date()) {
  const month = date.getMonth() + 1;
  const start = month >= 9 ? date.getFullYear() : date.getFullYear() - 1;
  const period = month >= 9 && month <= 11 ? "beginning" : month === 12 || month <= 3 ? "mid" : "end";
  return { schoolYear: `${start}-${start + 1}`, period };
}

export function yearOptions(current: string) {
  const start = Number(current.slice(0, 4)) || new Date().getFullYear();
  return [start + 1, start, start - 1, start - 2].map((y) => `${y}-${y + 1}`);
}

export function errorMessage(error: unknown, fallback: string) {
  const status = (error as { status?: number } | null)?.status;
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (status === 403) return message && !/^HTTP/.test(message) ? message : "אין הרשאה לפעולה זו, או שהתוספת האקולוגית אינה פעילה בארגון.";
  if (status === 409) return message && !/^HTTP/.test(message) ? message : "הנתונים עודכנו במקביל. יש לרענן ולנסות שוב; השינויים המקומיים נשמרו בטופס.";
  return message || fallback;
}

export function formatTime(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" });
}

export function answerText(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value.filter(Boolean).join(" · ");
  return (value || "").trim();
}

export function hasAnswer(value: string | string[] | undefined) {
  return Array.isArray(value) ? value.length > 0 : Boolean(value && value.trim());
}

export function questionnaireFor(contribution: EcoContribution, fallback?: EcoQuestionnaire | null): EcoQuestionnaire | null {
  const list = Object.values(ECO_QUESTIONNAIRES);
  return list.find((q) => q.profession === contribution.profession || q.profession_key === contribution.profession)
    || (fallback && fallback.profession === contribution.profession ? fallback : null);
}

export function cleanAnswers(answers: EcoAnswers): EcoAnswers {
  return Object.fromEntries(Object.entries(answers).filter(([, v]) => hasAnswer(v)));
}

export const CONTEXT_FIELDS: Array<{ key: keyof EcoContext; label: string; hint: string; long: boolean }> = [
  { key: "institution", label: "מסגרת חינוכית", hint: "שם הגן או המוסד, יישוב, סוג מסגרת", long: false },
  { key: "meetingDate", label: "תאריך הישיבה", hint: "", long: false },
  { key: "meetingDetails", label: "פרטי הישיבה", hint: "מקום, משתתפים נוספים, מטרת הישיבה", long: true },
  { key: "documentsUsed", label: "מסמכים שנעשה בהם שימוש", hint: "אבחונים, דוחות קודמים, תצפיות", long: true },
  { key: "childWishes", label: "רצונות הילד/ה", hint: "בלשון הילד/ה ככל האפשר", long: true },
  { key: "parentRequests", label: "בקשות ההורים", hint: "", long: true },
  { key: "team", label: "צוות משתתף", hint: "שם ותפקיד של כל משתתף/ת", long: true },
  { key: "accessibilityPhysical", label: "הנגשה פיזית ומבנית", hint: "כניסה, חצר, שירותים ומרחב", long: true },
  { key: "accessibilityFurniture", label: "הנגשת ריהוט וציוד", hint: "כיסא, שולחן ואביזרי עזר", long: true },
  { key: "accessibilityTrips", label: "הנגשת טיולים ופעילויות מחוץ לגן", hint: "", long: true },
  { key: "accessibilityAssistiveTech", label: "טכנולוגיה מסייעת", hint: "מכשיר, אפליקציה או כלי עזר", long: true },
  { key: "signOff", label: "חתימות ואישורים", hint: "שמות החותמים בלבד. שדה ריק יישאר ריק במסמך לחתימה ידנית.", long: true },
  { key: "evaluationDate", label: "תאריך הערכה מעצבת", hint: "", long: false },
  { key: "evaluationTeam", label: "הצוות המשתתף בהערכה", hint: "שם ותפקיד של כל משתתף/ת", long: true },
  { key: "formativeEvaluation", label: "הערכה מעצבת", hint: "", long: true },
  { key: "continuationRecommendations", label: "המלצות להמשך שנת הלימודים", hint: "", long: true },
  { key: "accessibilityRecommendations", label: "המלצות להנגשה או לשינויה", hint: "סביבתית ו/או טכנולוגית", long: true },
  { key: "communityReferrals", label: "המלצות נוספות והפניות לקהילה", hint: "", long: true },
  { key: "disagreements", label: "מחלוקות ועמדות שונות", hint: "תיעוד עמדות שלא הוסכמו", long: true },
];
