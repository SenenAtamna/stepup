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