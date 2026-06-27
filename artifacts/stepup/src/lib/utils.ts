import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format } from "date-fns";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * פורמט תאריך אחיד למערכת: יום/חודש/שנה
 * (יום ימין, חודש אמצע, שנה שמאל בתצוגת RTL)
 */
export function formatAppDate(date: Date | string | number) {
  const d = new Date(date);
  if (isNaN(d.getTime())) return "";
  return format(d, "dd/MM/yyyy");
}

/**
 * שנת הלימודים הנוכחית (מתחלפת באוגוסט). לדוגמה: "2025-2026".
 * חייב להישאר תואם ל-computeSchoolYear בצד השרת (api-server smart-content).
 */
export function getCurrentSchoolYear(date: Date = new Date()): string {
  const m = date.getMonth(); // 0=ינואר
  const y = date.getFullYear();
  const startYear = m >= 7 ? y : y - 1; // אוגוסט (7) ואילך = שנה חדשה
  return `${startYear}-${startYear + 1}`;
}