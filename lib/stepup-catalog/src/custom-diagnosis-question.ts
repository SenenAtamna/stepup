/**
 * The free-text diagnosis question is added to every questionnaire domain.
 * The client renders it and the server must recognise its saved answers.
 */
export const CUSTOM_DIAGNOSIS_IMPACT_TEXT =
  "כיצד תיאור האבחנה החופשית מתבטא בתחום זה, ואילו התאמות או שיקולי בטיחות מסייעים להשתתפות?";

export const CUSTOM_DIAGNOSIS_IMPACT_OPTIONS = [
  "התיאור אינו משפיע באופן ניכר על ההשתתפות בתחום",
  "ניכרת השפעה נקודתית, והילד/ה מתפקד/ת עם התאמה פשוטה",
  "נדרשים תיווך או התאמות קבועות כדי להשתתף",
  "נדרשת תמיכה צמודה או התאמה משמעותית בשגרה",
  "יש שיקול בטיחות או נגישות שדורש תכנון מקצועי",
  "לא נצפה / לא רלוונטי",
] as const;

export function customDiagnosisImpactQuestionId(domainId: string): string {
  return `${domainId}_custom_dx_impact`;
}
