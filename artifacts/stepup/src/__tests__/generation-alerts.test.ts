import { describe, expect, it } from "vitest";
import {
  generationToastMessage,
  REPLACE_IEP_MESSAGE,
  userFacingGenerationMessage,
} from "@/lib/generation-alerts";

describe("generation alert copy", () => {
  it("never shows save_failed or English save errors to therapists", () => {
    expect(userFacingGenerationMessage("save_failed", "גיבוי")).toMatch(/[\u0590-\u05FF]/);
    expect(userFacingGenerationMessage("save_failed", "גיבוי")).not.toMatch(/save_failed/i);
    expect(
      userFacingGenerationMessage("Failed to save the generated report.", "גיבוי"),
    ).not.toMatch(/Failed to save/i);
    expect(userFacingGenerationMessage("Success. No rows returned", "גיבוי")).toMatch(
      /[\u0590-\u05FF]/,
    );
    expect(userFacingGenerationMessage("Success. No rows returned", "גיבוי")).not.toMatch(
      /Success|No rows/i,
    );
    expect(
      generationToastMessage({
        kind: "error",
        title: 'שגיאה ביצירת תל"א',
        message: "save_failed",
      }),
    ).not.toMatch(/save_failed/i);
  });

  it("asks the therapist to confirm replacing an existing תל\"א", () => {
    expect(userFacingGenerationMessage("period_exists", "גיבוי")).toBe(REPLACE_IEP_MESSAGE);
    expect(userFacingGenerationMessage("already_exists", "גיבוי")).toBe(REPLACE_IEP_MESSAGE);
  });

  it("explains a failed parent update in Hebrew", () => {
    expect(userFacingGenerationMessage("parent_update_failed", "גיבוי")).toMatch(
      /עדכון להורים/,
    );
    expect(userFacingGenerationMessage("parent_update_failed", "גיבוי")).not.toMatch(
      /parent_update_failed/,
    );
  });
});
