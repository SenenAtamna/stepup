import { describe, expect, it } from "vitest";
import {
  decodeCalendarEventMetadata,
  encodeCalendarEventMetadata,
  normalizeCalendarEventDuration,
} from "@/lib/calendar-event-metadata";

describe("calendar one-off event metadata", () => {
  it("round trips duration, event mode, optional child, participants, and notes in the existing description field", () => {
    const encoded = encodeCalendarEventMetadata({
      durationMinutes: 75,
      eventMode: "meeting",
      eventCategory: null,
      childId: "child-1",
      participants: ["מחנכת", "הורה", "מחנכת", ""],
      note: "לסכם התאמות",
    });
    expect(decodeCalendarEventMetadata(encoded)).toEqual({
      durationMinutes: 75,
      eventMode: "meeting",
      eventCategory: null,
      childId: "child-1",
      childType: "private",
      organizationId: null,
      participants: ["מחנכת", "הורה"],
      note: "לסכם התאמות",
    });
  });

  it("round trips an organization child with its organization id", () => {
    const encoded = encodeCalendarEventMetadata({
      childId: "org-child-1",
      childType: "organization",
      organizationId: "organization-1",
    });

    expect(decodeCalendarEventMetadata(encoded)).toMatchObject({
      childId: "org-child-1",
      childType: "organization",
      organizationId: "organization-1",
    });
  });

  it("preserves legacy free-text descriptions and applies a safe default duration", () => {
    expect(decodeCalendarEventMetadata("הערת אירוע ישנה")).toEqual({
      durationMinutes: 45,
      eventMode: "meeting",
      eventCategory: null,
      childId: null,
      childType: null,
      organizationId: null,
      participants: [],
      note: "הערת אירוע ישנה",
    });
  });

  it("treats associations saved before the organization discriminator as private", () => {
    const legacy = "__STEPUP_CALENDAR_EVENT_V1__:" + JSON.stringify({
      durationMinutes: 45,
      childId: "private-child-1",
      participants: [],
      note: "",
    });

    expect(decodeCalendarEventMetadata(legacy)).toMatchObject({
      childId: "private-child-1",
      childType: "private",
      organizationId: null,
    });
  });

  it("bounds invalid duration values", () => {
    expect(normalizeCalendarEventDuration("bad")).toBe(45);
    expect(normalizeCalendarEventDuration(0)).toBe(5);
    expect(normalizeCalendarEventDuration(900)).toBe(480);
  });

  it("round trips date-only calendar items without changing the database schema", () => {
    expect(decodeCalendarEventMetadata(encodeCalendarEventMetadata({
      eventMode: "date",
      durationMinutes: 5,
      note: "ועדת מעקב",
    }))).toMatchObject({
      eventMode: "date",
      durationMinutes: 5,
      note: "ועדת מעקב",
    });
  });
});
