/**
 * Therapist-facing copy for generation toasts and the in-app bell.
 * Server notifications sometimes still carry error codes (`save_failed`) or
 * Postgres English; never show those verbatim.
 */

import { EMPTY_RETURNING_HEBREW, isEmptyReturningError } from "@/utils/db-error";

export const REPLACE_IEP_CODES = new Set(["already_exists", "period_exists"]);

export const REPLACE_IEP_MESSAGE =
  'כבר קיימת תל"א פעילה למטופל. אם ברצונך להחליף אותה — אשרי את ההחלפה ושלחי.';

export const BACKGROUND_GENERATION_MESSAGE =
  "הבקשה נשמרה. השרת ימשיך ליצור את המסמך גם אם תסגרו את האפליקציה. כשהמסמך יהיה מוכן, יישלח אליכם מייל עם קישור מאובטח.";

export function isReplaceIepCode(code?: string | null): boolean {
  return Boolean(code && REPLACE_IEP_CODES.has(code));
}

const HEBREW = /[\u0590-\u05FF]/;

export function userFacingGenerationMessage(
  raw: string | null | undefined,
  fallback: string,
): string {
  const text = (raw || "").trim();
  if (!text) return fallback;
  const lower = text.toLowerCase();
  if (isEmptyReturningError(text)) {
    return EMPTY_RETURNING_HEBREW;
  }
  if (/אין חיבור לשרת|AI_INTEGRATIONS_OPENAI|incorrect api key|invalid_api_key/.test(lower)) {
    return "אין חיבור לשירות החכם. בדקו את הגדרות החיבור ונסו שוב.";
  }
  if (
    /save_failed|failed to save|failed saved|duplicate key|unique_iep_per_child|23505/.test(
      lower,
    )
  ) {
    return 'לא ניתן היה לשמור את התל"א. אם כבר קיימת תוכנית פעילה למטופל, מחקו אותה או נסו שוב בעוד רגע.';
  }
  if (/parent_update_failed|לא ניתן היה ליצור עדכון להורים/.test(lower)) {
    return "לא ניתן היה ליצור עדכון להורים. תעדו מפגש עם הערות, ואז נסו שוב.";
  }
  if (/archive_failed/.test(lower)) {
    return 'לא ניתן היה להעביר את התל"א הקודמת לארכיון. אנא נסו שוב.';
  }
  if (/period_exists|already_exists/.test(lower)) {
    return REPLACE_IEP_MESSAGE;
  }
  if (/generation failed|http \d{3}/.test(lower)) {
    return fallback;
  }
  if (HEBREW.test(text) && text.length <= 280) return text;
  return fallback;
}

export function generationToastMessage(note: {
  kind?: string;
  title?: string;
  message?: string;
}): string {
  const fallback =
    note.kind === "ready"
      ? note.title || "המסמך מוכן לצפייה"
      : note.title || "יצירת המסמך נכשלה. אפשר לנסות שוב מההתראות.";
  return userFacingGenerationMessage(note.message || note.title, fallback);
}
