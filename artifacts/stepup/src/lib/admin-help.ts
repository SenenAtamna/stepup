/** Admin WhatsApp used as the in-app help contact. */
export const ADMIN_WHATSAPP_DISPLAY = "054-9397798";
export const ADMIN_WHATSAPP_E164 = "972549397798";

export function adminWhatsAppUrl(prefill?: string): string {
  const base = `https://wa.me/${ADMIN_WHATSAPP_E164}`;
  if (!prefill?.trim()) return base;
  return `${base}?text=${encodeURIComponent(prefill.trim())}`;
}

/** Convert an Israeli national / +972 number to digits for wa.me. */
export function israeliPhoneToE164(phone: string): string | null {
  const n = phone.trim().replace(/[\s\-().]/g, "");
  if (/^\+972[1-9]\d{7,8}$/.test(n)) return n.slice(1);
  if (/^972[1-9]\d{7,8}$/.test(n)) return n;
  if (/^0[1-9]\d{7,8}$/.test(n)) return `972${n.slice(1)}`;
  return null;
}

export function whatsAppUrlForNumber(phone: string, prefill?: string): string | null {
  const e164 = israeliPhoneToE164(phone);
  if (!e164) return null;
  const base = `https://wa.me/${e164}`;
  if (!prefill?.trim()) return base;
  return `${base}?text=${encodeURIComponent(prefill.trim())}`;
}

export const ADMIN_WHATSAPP_PRESETS = {
  help: "שלום, אני צריך עזרה ב-StepUp",
  issue: "שלום, אני רוצה לדווח על תקלה ב-StepUp.\nתיאור התקלה:\nבאיזה מסך זה קרה:",
  support:
    "שלום, אני פונה לקבלת עזרה או לדיווח על תקלה ב-StepUp.\nתיאור הפנייה:\nבאיזה מסך זה קרה:",
  join: "שלום, אני פונה לגבי הצטרפות ל-StepUp",
  upgrade: "שלום, אני מבקש להרחיב את חשבון StepUp ליותר מ־3 מטופלים פעילים.",
  payment: "שלום, שלחתי בקשת הצטרפות ל-StepUp. אשמח לקבל פרטי תשלום והנחיות להמשך.",
  renew: "שלום, אני צריך עזרה בחידוש המנוי ב-StepUp",
} as const;

/**
 * Build a WhatsApp message for sending a password reset link.
 */
export function buildPasswordResetWhatsAppMessage(
  fullName: string,
  resetLink: string
): string {
  return `שלום ${fullName}! 👋

הנה הקישור לאיפוס הסיסמה שלך ב-StepUp:

${resetLink}

הקישור תקף ל-24 שעות בלבד.

אם לא ביקשת לאפס סיסמה, אפשר להתעלם מההודעה.

בברכה,
צוות StepUp 🌟`;
}

/**
 * Generate a WhatsApp URL for sending a password reset link to a therapist.
 * Opens WhatsApp with a pre-filled message containing the reset link.
 */
export function sendPasswordResetViaWhatsApp(
  phone: string,
  fullName: string,
  resetLink: string
): string | null {
  const message = buildPasswordResetWhatsAppMessage(fullName, resetLink);
  return whatsAppUrlForNumber(phone, message);
}

/**
 * Build a WhatsApp welcome message for new therapists.
 */
export function buildWelcomeWhatsAppMessage(
  fullName: string,
  loginUrl: string,
  temporaryPassword?: string
): string {
  const passwordSection = temporaryPassword
    ? `סיסמה זמנית: ${temporaryPassword}
(מומלץ לשנות אחרי הכניסה הראשונה)

`
    : '';

  return `שלום ${fullName}! 👋

ברוכים הבאים ל-StepUp! 🎉

${passwordSection}הנה הקישור לכניסה למערכת:
${loginUrl}

צריכים עזרה? פנו אלינו בוואטסאפ.

בהצלחה!
צוות StepUp 🌟`;
}
