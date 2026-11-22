import { describe, expect, it } from "vitest";
import {
  decodeCalendarEventMetadata,
  encodeCalendarEventMetadata,
  normalizeCalendarEventDuration,
} from "@/lib/calendar-event-metadata";

describe("calendar one-off event metadata", () => {
  it("round trips duration, optional child, participants, and notes in the existing description field", () => {
    const encoded = encodeCalendarEventMetadata({
      durationMinutes: 75,
      childId: "child-1",
      participants: ["מחנכת", "הורה", "מחנכת", ""],
      note: "לסכם התאמות",
    });
    expect(decodeCalendarEventMetadata(encoded)).toEqual({
      durationMinutes: 75,
      childId: "child-1",
      participants: ["מחנכת", "הורה"],
      note: "לסכם התאמות",
    });
  });

  it("preserves legacy free-text descriptions and applies a safe default duration", () => {
    expect(decodeCalendarEventMetadata("הערת אירוע ישנה")).toEqual({
      durationMinutes: 45,
      childId: null,
      participants: [],
      note: "הערת אירוע ישנה",
    });
  });

  it("bounds invalid duration values", () => {
    expect(normalizeCalendarEventDuration("bad")).toBe(45);
    expect(normalizeCalendarEventDuration(0)).toBe(5);
    expect(normalizeCalendarEventDuration(900)).toBe(480);
  });
});
