export type CalendarEventMetadata = {
  durationMinutes: number;
  childId: string | null;
  participants: string[];
  note: string;
};

const METADATA_PREFIX = "__STEPUP_CALENDAR_EVENT_V1__:";
export const DEFAULT_CALENDAR_EVENT_DURATION_MINUTES = 45;

export function normalizeCalendarEventDuration(value: unknown): number {
  const duration = Number(value);
  if (!Number.isFinite(duration)) return DEFAULT_CALENDAR_EVENT_DURATION_MINUTES;
  return Math.min(480, Math.max(5, Math.round(duration)));
}

export function encodeCalendarEventMetadata(metadata: Partial<CalendarEventMetadata>): string {
  const normalized: CalendarEventMetadata = {
    durationMinutes: normalizeCalendarEventDuration(metadata.durationMinutes),
    childId: typeof metadata.childId === "string" && metadata.childId.trim()
      ? metadata.childId.trim()
      : null,
    participants: Array.isArray(metadata.participants)
      ? [...new Set(metadata.participants.map((value) => String(value).trim()).filter(Boolean))]
      : [],
    note: typeof metadata.note === "string" ? metadata.note.trim() : "",
  };
  return `${METADATA_PREFIX}${JSON.stringify(normalized)}`;
}

export function decodeCalendarEventMetadata(description: unknown): CalendarEventMetadata {
  const raw = typeof description === "string" ? description : "";
  if (!raw.startsWith(METADATA_PREFIX)) {
    return {
      durationMinutes: DEFAULT_CALENDAR_EVENT_DURATION_MINUTES,
      childId: null,
      participants: [],
      note: raw,
    };
  }

  try {
    const parsed = JSON.parse(raw.slice(METADATA_PREFIX.length)) as Partial<CalendarEventMetadata>;
    return {
      durationMinutes: normalizeCalendarEventDuration(parsed.durationMinutes),
      childId: typeof parsed.childId === "string" && parsed.childId.trim()
        ? parsed.childId.trim()
        : null,
      participants: Array.isArray(parsed.participants)
        ? [...new Set(parsed.participants.map((value) => String(value).trim()).filter(Boolean))]
        : [],
      note: typeof parsed.note === "string" ? parsed.note : "",
    };
  } catch {
    // Preserve an unknown or malformed legacy description instead of hiding it.
    return {
      durationMinutes: DEFAULT_CALENDAR_EVENT_DURATION_MINUTES,
      childId: null,
      participants: [],
      note: raw,
    };
  }
}
