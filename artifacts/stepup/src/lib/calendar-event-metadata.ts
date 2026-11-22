export type CalendarEventMetadata = {
  durationMinutes: number;
  eventMode: "meeting" | "date";
  eventCategory: string | null;
  childId: string | null;
  childType: "private" | "organization" | null;
  organizationId: string | null;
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
    eventMode: metadata.eventMode === "date" ? "date" : "meeting",
    eventCategory: typeof metadata.eventCategory === "string" && metadata.eventCategory.trim()
      ? metadata.eventCategory.trim()
      : null,
    childId: typeof metadata.childId === "string" && metadata.childId.trim()
      ? metadata.childId.trim()
      : null,
    childType: metadata.childId
      ? metadata.childType === "organization" ? "organization" : "private"
      : null,
    organizationId:
      metadata.childId && metadata.childType === "organization" &&
      typeof metadata.organizationId === "string" && metadata.organizationId.trim()
        ? metadata.organizationId.trim()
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
      eventMode: "meeting",
      eventCategory: null,
      childId: null,
      childType: null,
      organizationId: null,
      participants: [],
      note: raw,
    };
  }

  try {
    const parsed = JSON.parse(raw.slice(METADATA_PREFIX.length)) as Partial<CalendarEventMetadata>;
    return {
      durationMinutes: normalizeCalendarEventDuration(parsed.durationMinutes),
      eventMode: parsed.eventMode === "date" ? "date" : "meeting",
      eventCategory: typeof parsed.eventCategory === "string" && parsed.eventCategory.trim()
        ? parsed.eventCategory.trim()
        : null,
      childId: typeof parsed.childId === "string" && parsed.childId.trim()
        ? parsed.childId.trim()
        : null,
      childType: parsed.childId
        ? parsed.childType === "organization" ? "organization" : "private"
        : null,
      organizationId:
        parsed.childId && parsed.childType === "organization" &&
        typeof parsed.organizationId === "string" && parsed.organizationId.trim()
          ? parsed.organizationId.trim()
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
      eventMode: "meeting",
      eventCategory: null,
      childId: null,
      childType: null,
      organizationId: null,
      participants: [],
      note: raw,
    };
  }
}
