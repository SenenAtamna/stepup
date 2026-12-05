import { describe, expect, it } from "vitest";
import { formatAdminDate, formatAdminDateTime } from "@/utils/admin-date-format";

describe("admin date formatting", () => {
  it("formats dates in the Jerusalem timezone", () => {
    const value = "2026-01-01T22:30:00.000Z";
    const expected = new Intl.DateTimeFormat("he-IL", {
      dateStyle: "medium",
      timeZone: "Asia/Jerusalem",
    }).format(new Date(value));

    expect(formatAdminDate(value)).toBe(expected);
  });

  it("formats date and time in the Jerusalem timezone", () => {
    const value = "2026-01-01T22:30:00.000Z";
    const expected = new Intl.DateTimeFormat("he-IL", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Jerusalem",
    }).format(new Date(value));

    expect(formatAdminDateTime(value)).toBe(expected);
  });

  it.each([null, undefined, "", "not-a-date"])(
    "uses a clean fallback for %s",
    (value) => {
      expect(formatAdminDate(value)).toBe("—");
      expect(formatAdminDateTime(value)).toBe("—");
    },
  );
});
