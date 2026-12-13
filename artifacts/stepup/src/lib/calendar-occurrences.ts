import type {
  CalendarAttendanceStatus,
  CalendarTreatmentOccurrence,
  ScheduleItem,
  Session,
} from "@/lib/models";
import { localDateInput } from "@/lib/therapist-work";

export const CALENDAR_ATTENDANCE_LABELS: Record<CalendarAttendanceStatus, string> = {
  scheduled: "מתוכנן",
  held: "התקיים",
  cancelled: "בוטל",
  no_show: "לא הגיע",
};

export function occurrenceDateKey(date: Date): string {
  return localDateInput(date);
}

export function scheduleSlotIdentity(slot: ScheduleItem): string | null {
  const id = slot.occurrence_id?.trim();
  return id || null;
}

export function findOccurrenceForSchedule(
  occurrences: CalendarTreatmentOccurrence[],
  childId: string,
  slot: ScheduleItem,
  date: Date,
): CalendarTreatmentOccurrence | undefined {
  const scheduleSlotId = scheduleSlotIdentity(slot);
  if (!scheduleSlotId) return undefined;
  const dateKey = occurrenceDateKey(date);
  return occurrences.find(
    (occurrence) =>
      occurrence.child_id === childId &&
      occurrence.schedule_slot_id === scheduleSlotId &&
      occurrence.occurrence_date === dateKey,
  );
}

export function findLinkedSession<T extends Pick<Session, "calendar_occurrence_id">>(
  sessions: T[],
  occurrenceId: string | undefined,
): T | undefined {
  if (!occurrenceId) return undefined;
  return sessions.find((session) => session.calendar_occurrence_id === occurrenceId);
}

export function isMissingDocumentationWarning(
  occurrenceDate: Date,
  attendance: CalendarAttendanceStatus,
  hasDocumentation: boolean,
  now: Date = new Date(),
  occurrenceTime = "00:00",
): boolean {
  if (attendance === "cancelled" || attendance === "no_show" || hasDocumentation) return false;
  const [hours, minutes] = occurrenceTime.split(":").map(Number);
  const scheduledAt = new Date(
    occurrenceDate.getFullYear(),
    occurrenceDate.getMonth(),
    occurrenceDate.getDate(),
    Number.isFinite(hours) ? hours : 0,
    Number.isFinite(minutes) ? minutes : 0,
  );
  return scheduledAt.getTime() < now.getTime();
}

export function isUnlinkedSession(
  session: Session,
  occurrences: CalendarTreatmentOccurrence[],
): boolean {
  return !session.calendar_occurrence_id ||
    !occurrences.some((occurrence) => occurrence.id === session.calendar_occurrence_id);
}
