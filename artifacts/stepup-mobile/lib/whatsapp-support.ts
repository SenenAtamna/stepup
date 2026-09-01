export const ADMIN_WHATSAPP_DISPLAY = "054-9397798";
export const ADMIN_WHATSAPP_E164 = "972549397798";

export function adminWhatsAppIssueUrl(screenName?: string): string {
  const screenLine = screenName?.trim() ? `\nבאיזה מסך זה קרה: ${screenName.trim()}` : "";
  const message =
    "שלום, אני רוצה לדווח על תקלה ב-StepUp.\nתיאור התקלה:" +
    screenLine;
  return `https://wa.me/${ADMIN_WHATSAPP_E164}?text=${encodeURIComponent(message)}`;
}