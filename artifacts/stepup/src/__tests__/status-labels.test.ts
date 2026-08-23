import { describe, expect, it } from "vitest";
import {
  hebrewCategory,
  hebrewReportKind,
  hebrewStatus,
  isTechnicalEnglish,
} from "@/lib/status-labels";

describe("therapist-facing Hebrew status labels", () => {
  it("translates stored English tokens into clear Hebrew", () => {
    expect(hebrewStatus("progressing")).toBe("מתקדם");
    expect(hebrewStatus("stagnant")).toBe("ללא שינוי משמעותי");
    expect(hebrewStatus("achieved")).toBe("הושגה");
    expect(hebrewStatus("good")).toBe("במגמת שיפור");
    expect(hebrewStatus("not_started")).toBe("טרם התחיל");
  });

  it("hides unknown technical English instead of showing it", () => {
    expect(hebrewStatus("gpt-5-mini")).toBe("");
    expect(isTechnicalEnglish("fallback")).toBe(true);
    expect(hebrewCategory("general")).toBe("כללי");
  });

  it("keeps Hebrew values and labels report kinds in Hebrew", () => {
    expect(hebrewStatus("במגמת שיפור")).toBe("במגמת שיפור");
    expect(hebrewReportKind("progress")).toBe("סיכום טיפול");
    expect(hebrewReportKind("progress", "parent_snapshot")).toBe("עדכון להורים");
    expect(hebrewReportKind("iep")).toContain("תל");
    expect(hebrewReportKind("summary", "iep_archive")).toContain("תל");
  });
});
