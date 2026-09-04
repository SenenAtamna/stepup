import { describe, expect, it } from "vitest";
import { readObservationField } from "@/utils/session-observations";

describe("session observation markers", () => {
  it("reads the location marker without consuming following legacy fields", () => {
    const observations = [
      "**שיתוף פעולה:** טוב",
      "**מיקום התצפית:** חצר הגן",
      "**רמת מעורבות:** 4/5",
      "**מטרות שנעבדו:** השתתפות במשחק",
    ].join("\n");

    expect(readObservationField(observations, "מיקום התצפית")).toBe("חצר הגן");
    expect(readObservationField(observations, "רמת מעורבות")).toBe("4/5");
    expect(readObservationField(observations, "מיקום שלא קיים")).toBe("");
  });
});