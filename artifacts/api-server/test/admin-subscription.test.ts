import { afterEach, describe, expect, it, vi } from "vitest";
import { addCalendarMonths } from "../src/routes/admin-subscription";

describe("addCalendarMonths", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("clamps an end-of-month active expiry to the target month", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2023-12-01T00:00:00.000Z"));

    expect(addCalendarMonths("2024-01-31", 1).slice(0, 10)).toBe("2024-02-29");
    expect(addCalendarMonths("2024-03-31", 1).slice(0, 10)).toBe("2024-04-30");
  });

  it("starts an expired extension from today rather than the old expiry", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-27T09:30:00.000Z"));

    expect(addCalendarMonths("2020-01-31", 1).slice(0, 10)).toBe("2026-09-27");
  });

  it("preserves the calendar date when extending a timestamp", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-26T09:30:00.000Z"));

    expect(addCalendarMonths("2026-08-27T18:45:00.000Z", 3).slice(0, 10)).toBe(
      "2026-11-27",
    );
  });
});