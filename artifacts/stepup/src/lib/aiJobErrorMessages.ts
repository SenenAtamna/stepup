const AI_JOB_ERROR_MESSAGES: Record<string, string> = {
  child_age_invalid: "לא ניתן להפיק תוכנית שנתית עד לעדכון גיל תקין בפרופיל הילד/ה.",
  child_profile_incomplete: "יש להשלים גיל ולפחות שלושה תחומי תפקוד בפרופיל הילד/ה לפני הפקת התוכנית.",
  unsupported_profession: "לא ניתן להפיק תוכנית שנתית: לא זוהה מקצוע נתמך בתפקיד הארגוני או בתיק.",
  profile_profession_mismatch:
    "פרופיל הילד/ה שמור תחת מקצוע שונה מהמקצוע בפרופיל האישי שלך. יש לפתוח את הפרופיל המקצועי שלי ולשמור אותו מחדש כדי ליישר את המקצוע.",
  organization_profile_incomplete:
    "יש להשלים פרופיל מקצועי ארגוני מלא התואם לתפקיד הנוכחי לפני הפקת התוכנית.",
  approved_goal_required: "נדרשת לפחות מטרה פעילה ומאושרת אחת המשויכת למקצוע שלך.",
  approved_goal_unusable: "לא נמצאה מטרה מקצועית מאושרת שניתן להשתמש בה לאחר הסרת פרטים מזהים.",
};

export function getAIJobErrorMessage(errorCode: unknown): string | null {
  if (typeof errorCode !== "string") return null;
  return AI_JOB_ERROR_MESSAGES[errorCode] ?? null;
}
