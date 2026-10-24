import { describe, expect, it } from "vitest";
import {
  findCalendarEventConflict,
  findRecurringScheduleConflict,
  isValidScheduleSlot,
  nextScheduledSession,
  removeScheduleSlot,
  schedulesOverlap,
  upsertScheduleSlot,
  withStableScheduleOccurrenceId,
} from "@/lib/therapist-work";

describe("recurring treatment schedule rules", () => {
  const monday = new Date(2026, 7, 24, 8, 0, 0);
  const children = [
    {
      id: "child-1",
      name: "נועה",
      schedule: [{ day: "שני", startTime: "09:00", endTime: "10:00" }],
    },
    {
      id: "child-2",
      name: "יוסף",
      schedule: [{ day: "שלישי", startTime: "11:00", endTime: "11:45" }],
    },
  ];

  it("creates, edits, and deletes slots without losing legacy entries", () => {
    const created = upsertScheduleSlot(children[0].schedule, {
      day: "חמישי",
      startTime: "13:00",
      endTime: "13:45",
    });
    expect(created).toEqual([
      { day: "שני", startTime: "09:00", endTime: "10:00" },
      { day: "חמישי", startTime: "13:00", endTime: "13:45" },
    ]);

    const edited = upsertScheduleSlot(created, {
      day: "שני",
      startTime: "09:30",
      endTime: "10:30",
    }, 0);
    expect(edited[0]).toEqual({ day: "שני", startTime: "09:30", endTime: "10:30" });
    expect(edited[1]).toEqual(created[1]);
    expect(removeScheduleSlot(edited, 0)).toEqual([created[1]]);
  });

  it("assigns a stable occurrence ID once and preserves it on schedule edits", () => {
    const created = withStableScheduleOccurrenceId({
      day: "שני",
      startTime: "09:00",
      endTime: "09:45",
    }, undefined, () => "stable-slot-id");
    const edited = withStableScheduleOccurrenceId({
      day: "רביעי",
      startTime: "11:00",
      endTime: "11:45",
    }, created, () => "should-not-be-used");

    expect(created.occurrence_id).toBe("stable-slot-id");
    expect(edited).toMatchObject({
      day: "רביעי",
      startTime: "11:00",
      occurrence_id: "stable-slot-id",
    });
  });

  it("detects recurring overlaps but allows the slot being edited", () => {
    expect(schedulesOverlap(
      { day: "שני", startTime: "09:00", endTime: "10:00" },
      { day: "שני", startTime: "09:45", endTime: "10:15" },
    )).toBe(true);
    expect(findRecurringScheduleConflict(children, {
      day: "שני",
      startTime: "09:30",
      endTime: "10:30",
    })?.childName).toBe("נועה");
    expect(findRecurringScheduleConflict(children, {
      day: "שני",
      startTime: "09:30",
      endTime: "10:30",
    }, { childId: "child-1", scheduleIndex: 0 })).toBeNull();
  });

  it("detects a one-off event on the same weekday", () => {
    const conflict = findCalendarEventConflict([
      { title: "שיחת הורים", date: "2026-08-24T09:30:00" },
    ], {
      day: "שני",
      startTime: "09:00",
      endTime: "10:00",
    });
    expect(conflict).toMatchObject({ reason: "event", eventTitle: "שיחת הורים" });
    expect(findCalendarEventConflict([
      { title: "שיחת הורים", date: "2026-08-24T09:30:00" },
    ], {
      day: "שלישי",
      startTime: "09:00",
      endTime: "10:00",
    })).toBeNull();
  });

  it("accepts old slots without endTime and rejects invalid ranges", () => {
    expect(isValidScheduleSlot({ day: "רביעי", startTime: "14:00" })).toBe(true);
    expect(isValidScheduleSlot({ day: "רביעי", startTime: "14:00", endTime: "13:00" })).toBe(false);
    expect(isValidScheduleSlot({ day: "לא יום", startTime: "14:00", endTime: "14:45" })).toBe(false);

    expect(nextScheduledSession([
      { day: "שני", startTime: "09:00" },
      { day: "שני", startTime: "15:00", endTime: "15:45" },
    ], monday)).toEqual({ date: "2026-08-24", time: "09:00", isToday: true });
    expect(nextScheduledSession([
      { day: "שני", startTime: "09:00" },
      { day: "שני", startTime: "15:00", endTime: "15:45" },
    ], new Date(2026, 7, 24, 10, 0, 0))).toEqual({
      date: "2026-08-24",
      time: "15:00",
      isToday: true,
    });
  });
});