const FUTURE_ACTION_VERBS = [
  "יבצע", "תבצע",
  "ילמד", "תלמד",
  "ישתתף", "תשתתף",
  "יזהה", "תזהה",
  "יבקש", "תבקש",
  "יעבור", "תעבור",
  "יביע", "תביע",
  "יציג", "תציג",
  "יכין", "תכין",
  "יפנה", "תפנה",
  "יבחר", "תבחר",
  "ישתמש", "תשתמש",
  "יקרא", "תקרא",
  "יכתוב", "תכתוב",
  "יארגן", "תארגן",
  "ישלים", "תשלים",
  "יתנסה", "תתנסה",
  "יעקוב", "תעקוב",
  "יתאר", "תתאר",
  "יענה", "תענה",
  "ישמור", "תשמור",
  "יאכל", "תאכל",
  "יעתיק", "תעתיק",
  "ייזום", "תיזום",
  "יפתור", "תפתור",
  "יתכנן", "תתכנן",
  "יוכל", "תוכל",
] as const;

const OPTIONAL_SUBJECT = /^(?:(?:התלמיד(?:\/ה|ה)?|הילד(?:\/ה|ה)?|היא|הוא)\s+)/u;
const FUTURE_ACTION_VERB_PATTERN = FUTURE_ACTION_VERBS.join("|");
const FUTURE_ACTION_START = new RegExp(
  `^(?:${FUTURE_ACTION_VERB_PATTERN})(?:/(?:${FUTURE_ACTION_VERB_PATTERN}))?(?=$|[\\s,.;:!?־–—])`,
  "u",
);

export const GOAL_WORDING_ADVISORY =
  "משפט פעולה בעתיד מתאים בדרך כלל ליעד קצר תחת מטרת־על כללית. אפשר להשאיר, לערוך או לשמור כך.";

/**
 * Advisory-only wording hint for overarching-goal fields.
 * It never validates, transforms, or rejects the entered text.
 */
export function shouldShowFutureTenseGoalAdvisory(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const text = value.trim().replace(/^[\s"'״׳([{]+/u, "");
  if (!text) return false;
  const withoutSubject = text.replace(OPTIONAL_SUBJECT, "");
  return FUTURE_ACTION_START.test(withoutSubject);
}
