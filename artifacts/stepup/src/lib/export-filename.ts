const INVALID_FILENAME_CHARACTERS = /[<>:"/\\|?*\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;

function cleanFilenamePart(value: string): string {
  return value
    .replace(INVALID_FILENAME_CHARACTERS, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function israelDate(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(date);
  const value = (type: "day" | "month" | "year") =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${value("day")}-${value("month")}-${value("year")}`;
}

/**
 * Builds a safe download name locally in the browser. Patient names passed
 * here must never be included in API requests or AI prompts.
 */
export function buildExportFilename(
  documentTypeLabel: string,
  childName: string | null | undefined,
  extension: string,
  date = new Date(),
): string {
  const safeLabel = cleanFilenamePart(documentTypeLabel) || "מסמך";
  const safeName = cleanFilenamePart(childName ?? "");
  const safeExtension = extension.replace(/^\.+/, "").replace(/[^a-z0-9]/gi, "").toLowerCase() || "bin";
  const namePart = safeName ? ` - ${safeName}` : "";
  return `${safeLabel}${namePart} - ${israelDate(date)}.${safeExtension}`;
}
