const DATE_FALLBACK = "—";
const DATE_FORMATTER = new Intl.DateTimeFormat("he-IL", {
  dateStyle: "medium",
  timeZone: "Asia/Jerusalem",
});
const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("he-IL", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jerusalem",
});

function parseAdminDate(value: string | null | undefined): Date | null {
  if (!value?.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatAdminDate(value: string | null | undefined): string {
  const date = parseAdminDate(value);
  return date ? DATE_FORMATTER.format(date) : DATE_FALLBACK;
}

export function formatAdminDateTime(value: string | null | undefined): string {
  const date = parseAdminDate(value);
  return date ? DATE_TIME_FORMATTER.format(date) : DATE_FALLBACK;
}
