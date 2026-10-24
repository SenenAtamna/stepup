import { describe, expect, it } from "vitest";
import {
  CALENDAR_ATTENDANCE_LABELS,
  findLinkedSession,
  findOccurrenceForSchedule,
  isMissingDocumentationWarning,
  isUnlinkedSession,
} from "@/lib/calendar-occurrences";
import type { CalendarTreatmentOccurrence, ScheduleItem, Session } from "@/lib/models";

const firstSlot: ScheduleItem = {
  day: "שני",
  startTime: "09:00",
  endTime: "09:45",
  occurrence_id: "slot-a",
};
const secondSlot: ScheduleItem = {
  day: "שני",
  startTime: "09:00",
  endTime: "10:00",
  occurrence_id: "slot-b",
};
const occurrences: CalendarTreatmentOccurrence[] = [
  {
    id: "occurrence-a",
    therapist_id: "therapist-1",
    child_id: "child-1",
    schedule_slot_id: "slot-a",
    occurrence_date: "2026-10-19",
    start_time: "09:00",
    end_time: "09:45",
    attendance_status: "held",
  },
  {
    id: "occurrence-b",
    therapist_id: "therapist-1",
    child_id: "child-1",
    schedule_slot_id: "slot-b",
    occurrence_date: "2026-10-19",
    start_time: "09:00",
    end_time: "10:00",
    attendance_status: "scheduled",
  },
];

describe("dated calendar treatment occurrences", () => {
  it("keeps simultaneous appointments separate by stable slot identity", () => {
    const date = new Date(2026, 9, 19, 12);
    expect(findOccurrenceForSchedule(occurrences, "child-1", firstSlot, date)?.id)
      .toBe("occurrence-a");
    expect(findOccurrenceForSchedule(occurrences, "child-1", secondSlot, date)?.id)
      .toBe("occurrence-b");
    expect(findOccurrenceForSchedule(occurrences, "different-child", firstSlot, date))
      .toBeUndefined();
  });

  it("keeps a schedule edit tied to its original slot identity, not its array position or time", () => {
    const editedSlot = { ...firstSlot, startTime: "11:30" };
    expect(findOccurrenceForSchedule(
      occurrences,
      "child-1",
      editedSlot,
      new Date(2026, 9, 19, 12),
    )?.id).toBe("occurrence-a");
  });

  it("shows missing documentation only for elapsed, active occurrences", () => {
    const past = new Date(2026, 9, 19, 0);
    const future = new Date(2026, 9, 26, 0);
    const today = new Date(2026, 9, 23, 0);
    const now = new Date(2026, 9, 23, 12);
    expect(isMissingDocumentationWarning(past, "scheduled", false, now)).toBe(true);
    expect(isMissingDocumentationWarning(future, "scheduled", false, now)).toBe(false);
    expect(isMissingDocumentationWarning(today, "scheduled", false, now, "09:00")).toBe(true);
    expect(isMissingDocumentationWarning(today, "scheduled", false, now, "15:00")).toBe(false);
    expect(isMissingDocumentationWarning(past, "cancelled", false, now)).toBe(false);
    expect(isMissingDocumentationWarning(past, "no_show", false, now)).toBe(false);
    expect(isMissingDocumentationWarning(past, "held", true, now)).toBe(false);
  });

  it("links only by explicit occurrence ID and keeps unlinked same-day history separate", () => {
    const linked: Session = {
      id: "session-linked",
      child_id: "child-1",
      date: "2026-10-19T09:00:00.000Z",
      observations: "תיעוד",
      is_locked: false,
      created_at: "2026-10-19T09:00:00.000Z",
      calendar_occurrence_id: "occurrence-a",
    };
    const legacySameDay: Session = {
      ...linked,
      id: "session-legacy",
      calendar_occurrence_id: null,
    };
    expect(findLinkedSession([linked, legacySameDay], "occurrence-a")?.id)
      .toBe("session-linked");
    expect(isUnlinkedSession(legacySameDay, occurrences)).toBe(true);
    expect(isUnlinkedSession(linked, occurrences)).toBe(false);
  });

  it("uses explicit Hebrew labels for each attendance state", () => {
    expect(CALENDAR_ATTENDANCE_LABELS).toEqual({
      scheduled: "מתוכנן",
      held: "התקיים",
      cancelled: "בוטל",
      no_show: "לא הגיע",
    });
  });
});
