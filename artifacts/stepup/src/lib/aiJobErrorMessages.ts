const AI_JOB_ERROR_MESSAGES: Record<string, string> = {
  child_age_invalid: "לא ניתן להפיק תוכנית שנתית עד לעדכון גיל תקין בפרופיל הילד/ה.",
  child_profile_incomplete: "חסרים פרטי חובה בפרופיל הילד/ה. יש להשלים את פרטי התיק ולהפעיל מחדש.",
  unsupported_profession: "לא זוהה מקצוע נתמך בפרופיל האישי או בתיק. יש לבדוק את הגדרת המקצוע לפני הפעלה מחדש.",
  profile_profession_mismatch:
    "פרופיל הילד/ה שמור תחת מקצוע שונה מהמקצוע בפרופיל האישי שלך. יש לפתוח את הפרופיל המקצועי שלי ולשמור אותו מחדש כדי ליישר את המקצוע.",
  organization_profile_incomplete:
    "יש להשלים פרופיל מקצועי ארגוני מלא התואם לתפקיד הנוכחי לפני הפקת התוכנית.",
  approved_goal_required: "נדרשת לפחות מטרה פעילה ומאושרת אחת המשויכת למקצוע שלך.",
  approved_goal_unusable: "לא נמצאה מטרה מקצועית מאושרת שניתן להשתמש בה לאחר הסרת פרטים מזהים.",
  exhausted: "מכסת היצירה מוצתה. יש לבדוק את המכסה או לנסות שוב לאחר התחדשותה.",
  progress_check_requires_three_sessions: "יש לתעד לפחות שלושה מפגשים בתיק לפני הפקת ניתוח התקדמות.",
  summary_requires_documented_session: "יש לתעד לפחות מפגש אחד בתיק לפני הפקת סיכום טיפול.",
  session_count_unavailable: "אירעה תקלה זמנית באימות מספר המפגשים. אפשר לנסות שוב כעת.",
  organization_session_count_unavailable: "אירעה תקלה זמנית באימות מספר המפגשים הארגוניים. אפשר לנסות שוב כעת.",
  session_preparation_unavailable: "אירעה תקלה זמנית בהפקת הכנת המפגש. אפשר לנסות שוב כעת.",
  session_evidence_unavailable: "אירעה תקלה זמנית בטעינת תיעוד המפגשים. אפשר לנסות שוב כעת.",
  restart_requires_retry: "התהליך הופסק עקב אתחול זמני של השרת. אפשר לנסות שוב מאותו מידע.",
  provider_unavailable: "שירות יצירת התוכן אינו זמין זמנית. אפשר לנסות שוב בעוד רגע.",
  background_route_failed: "אירעה תקלה זמנית בהרצת המשימה ברקע. אפשר לנסות שוב.",
  background_worker_failed: "אירעה תקלה זמנית בהרצת המשימה ברקע. אפשר לנסות שוב.",
  profile_lookup_unavailable: "אירעה תקלה זמנית בטעינת פרטי הפרופיל. אפשר לנסות שוב בעוד רגע.",
  db_unavailable: "אירעה תקלה זמנית בחיבור למסד הנתונים. אפשר לנסות שוב בעוד רגע.",
};

const NON_RETRYABLE_ERROR_CODES = new Set([
  "child_profile_incomplete",
  "child_age_invalid",
  "profile_profession_mismatch",
  "unsupported_profession",
  "organization_profile_incomplete",
  "approved_goal_required",
  "approved_goal_unusable",
  "exhausted",
  "progress_check_requires_three_sessions",
  "summary_requires_documented_session",
]);

const NON_RETRYABLE_HTTP_STATUSES = new Set([400, 401, 403, 404, 422]);

export function getAIJobErrorMessage(errorCode: unknown): string | null {
  if (typeof errorCode !== "string") return null;
  return AI_JOB_ERROR_MESSAGES[errorCode] ?? null;
}

export function isAIJobErrorRetryable(
  retryable: unknown,
  errorCode?: unknown,
  httpStatus?: unknown,
): boolean {
  if (retryable === false) return false;
  if (typeof errorCode === "string" && NON_RETRYABLE_ERROR_CODES.has(errorCode)) return false;
  if (typeof httpStatus === "number" && NON_RETRYABLE_HTTP_STATUSES.has(httpStatus)) return false;
  return true;
}
