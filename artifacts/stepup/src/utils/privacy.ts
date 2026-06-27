import { Child } from "@/lib/models";

/**
 * מזהה ייחודי להחלפת השם בתהליך העיבוד
 */
export const NAME_TOKEN = "[PATIENT_NAME]";
export const ID_TOKEN = "[PATIENT_ID]";

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// PHI patterns — mirror of the authoritative server-side egress guard
// (artifacts/api-server/src/routes/smart-content/redaction.ts). This client pass
// is defense-in-depth only; the server remains the real control.
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_RE = /(?:\+972[-\s.]?|\b0)\d(?:[-\s.]?\d){7,9}\b/g;
// Israeli national ID — 9 consecutive digits (no separators).
const ID_BARE_RE = /\b\d{9}\b/g;
// ID in additional real-world formats: an ID keyword (HE "תעודת זהות" / "ת.ז" /
// 'ת"ז' / EN "ID") followed by a digit group with optional separators or prefix.
const ID_KEYWORD_RE =
  /(תעודת\s*זהות|מספר\s*זהות|מס['׳]\s*זהות|ת\s*['׳"]\s*ז\.?|ת\s*\.\s*ז\.?|\bID(?:\s*(?:number|no\.?|#))?)([^\d\n]{0,15}?)(\d[\d.\-/]{5,12}\d)/gi;
const DOB_RE =
  /(תאריך\s*לידה|ת\.?\s*לידה|נולד[הות]?|יום\s*הולדת|date of birth|DOB|born)([^\d\n]{0,12}?)((?:\d{1,2}[./-]){2}\d{2,4})/gi;
const ADDRESS_RE =
  /(רחוב|רח['׳]|שדרות|שד['׳]|דרך|סמטה|מען|כתובת)\s+[^\n.,;:]{1,40}/g;
const RELATIVE_RE =
  /(אימא|אמא|אבא|סבתא|סבא|דודה|דוד|אחות)\s+([\u0590-\u05FF]{2,12})/g;
const RELATIVE_STOPWORDS = new Set([
  "של", "שלה", "שלו", "שלהם", "היא", "הוא", "הם", "הן", "לא", "כן", "מאוד",
  "מספרת", "מספר", "מדווחת", "מדווח", "אמרה", "אמר", "ביקשה", "ביקש", "רוצה",
  "ציינה", "ציין", "טוענת", "טוען", "חושבת", "חושב", "שמה", "שם", "וגם", "אבל",
  "כי", "עם", "אצל", "בבית", "בבוקר", "מגיעה", "מגיע", "נוכחת", "נוכח",
]);

/**
 * מחליף פרטים מזהים בטוקנים ייחודיים כדי לשמור על פרטיות מול המערכת החכמה
 */
export const anonymizeChildData = (child: Child, data: any) => {
  // יצירת עותק עמוק של הנתונים
  const anonymized = JSON.parse(JSON.stringify(data));
  
  // החלפת השם בנתונים המובנים
  if (anonymized.childName) {
    anonymized.childName = NAME_TOKEN;
  }

  // יצירת רגקס לזיהוי השם
  const nameRegex = child.name?.trim()
    ? new RegExp(escapeRegExp(child.name.trim()), "gi")
    : null;

  // ערכים מזהים ידועים מרשומת המטופל (שמות הורים/אפוטרופוס/אחים/איש קשר אם קיימים)
  // — נמחקים מילולית בכל מופע. מראה את הצד השרת (collectKnownIdentifiers).
  const KNOWN_IDENTIFIER_FIELDS = [
    "parent_name", "parent_names", "parents_name", "guardian_name", "guardians_name",
    "mother_name", "father_name", "mom_name", "dad_name",
    "sibling_name", "sibling_names", "brother_name", "sister_name", "caregiver_name",
    "contact_name", "emergency_contact", "emergency_contact_name",
    "parent_phone", "parents_phone", "guardian_phone", "contact_phone", "emergency_phone",
    "parent_email", "guardian_email", "contact_email",
    "phone", "email", "address", "home_address",
  ];
  const extraValues: string[] = [];
  const childRecord = child as unknown as Record<string, unknown>;
  for (const field of KNOWN_IDENTIFIER_FIELDS) {
    const value = childRecord[field];
    if (typeof value === "string" && value.trim().length >= 2) {
      extraValues.push(value.trim());
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === "string" && item.trim().length >= 2) {
          extraValues.push(item.trim());
        }
      }
    }
  }
  
  const processObject = (obj: any) => {
    for (const key in obj) {
      if (typeof obj[key] === 'string') {
        let processed = obj[key];

        // פרטים מזהים מובנים (סדר חשוב: דוא"ל, טלפון, ת"ז)
        processed = processed.replace(EMAIL_RE, "[EMAIL]");
        processed = processed.replace(PHONE_RE, "[PHONE]");
        processed = processed.replace(
          ID_KEYWORD_RE,
          (_m, kw, gap) => `${kw}${gap}${ID_TOKEN}`,
        );
        processed = processed.replace(ID_BARE_RE, ID_TOKEN);

        // תאריך לידה (רק התאריך שצמוד למילת מפתח)
        processed = processed.replace(
          DOB_RE,
          (_m, kw, sep) => `${kw}${sep}[DOB]`,
        );

        // כתובות
        processed = processed.replace(ADDRESS_RE, (_m, kw) => `${kw} [ADDRESS]`);

        // שמות בני משפחה (שמרני — מדלג על מילים נפוצות)
        processed = processed.replace(RELATIVE_RE, (m, kw, nameTok) =>
          RELATIVE_STOPWORDS.has(nameTok) ? m : `${kw} [RELATIVE]`,
        );

        // החלפת שם המטופל בטוקן הניתן לשחזור
        if (nameRegex) {
          processed = processed.replace(nameRegex, NAME_TOKEN);
        }

        // ערכים מזהים ידועים מהרשומה (שמות בני משפחה/איש קשר) — מחיקה מילולית
        for (const value of extraValues) {
          processed = processed.replace(
            new RegExp(escapeRegExp(value), "gi"),
            "[REDACTED]",
          );
        }

        obj[key] = processed;
      } else if (typeof obj[key] === 'object' && obj[key] !== null) {
        processObject(obj[key]);
      }
    }
  };

  processObject(anonymized);
  
  return anonymized;
};

/**
 * מחזיר את השם האמיתי לתוך הטקסט שהתקבל מהמערכת
 */
export const restoreRealName = (htmlContent: string, realName: string) => {
  if (!htmlContent) return htmlContent;
  // החלפת הטוקן בשם האמיתי
  return htmlContent.split(NAME_TOKEN).join(realName);
};