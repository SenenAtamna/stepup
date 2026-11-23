import { describe, expect, it } from "vitest";
import { validatePlanDocumentContent } from "@workspace/stepup-catalog/plan-documents";
import { validatePrivateSharedPlanContent } from "../src/lib/private-shared-plan-validation";
import { buildPrivateSharedPlanDocx } from "../src/lib/private-shared-plan-docx";

describe("private shared-plan validation", () => {
  it("keeps incomplete TAHI drafts saveable without weakening complete validation", () => {
    const partial = { values: {}, repeatSections: {} };
    expect(validatePlanDocumentContent("tachi_inclusion_plan", partial, { requireComplete: true }).ok).toBe(false);
    expect(validatePrivateSharedPlanContent("shared_tahi", "draft", partial).ok).toBe(true);
  });

  it("keeps incomplete shared-TALA drafts saveable and requires a separate goal gate", () => {
    const partial = {
      values: {},
      repeatSections: {
        shared_ecological_goals: [{
          id: "goal-1",
          linkedGoalIds: [],
          values: { target_environments: [], measurable_objectives: "", measurable_success_indicators: "", timeframe: "" },
        }],
      },
    };
    expect(validatePrivateSharedPlanContent("shared_tala", "draft", partial).ok).toBe(true);
    expect(validatePrivateSharedPlanContent("shared_tala", "submitted", { values: {}, repeatSections: {} }))
      .toMatchObject({ ok: false, error: expect.stringContaining("לפחות מטרה") });
  });

  it("accepts a complete shared-TALA goal without applying the TAHI six-domain rule", () => {
    const completeGoal = {
      id: "goal-1",
      linkedGoalIds: [],
      values: {
        target_environments: ["חצר"],
        measurable_objectives: "יצטרף למשחק משותף",
        measurable_success_indicators: "ב-4 מתוך 5 הזדמנויות",
        timeframe: "עד סוף השנה",
      },
    };
    const result = validatePrivateSharedPlanContent("shared_tala", "submitted", {
      values: {},
      repeatSections: { shared_ecological_goals: [completeGoal] },
    });
    expect(result.ok).toBe(true);
  });

  it("builds a Word document with RTL-compatible DOCX output", async () => {
    const file = await buildPrivateSharedPlanDocx({
      planType: "shared_tala",
      childName: "ילד/ה",
      schoolYear: "2026-2027",
      settingLabel: "גן חינוך מיוחד",
      period: "beginning",
      status: "draft",
      version: 1,
      content: {
        values: {},
        repeatSections: {
          shared_ecological_goals: [{
            id: "goal-1",
            linkedGoalIds: [],
            values: {
              target_environments: ["חצר"],
              measurable_objectives: "השתתפות במשחק",
              measurable_success_indicators: "4 מתוך 5 פעמים",
              timeframe: "עד סוף השנה",
            },
          }],
        },
      },
      contributors: [{ name: "אשת צוות", profession: "גננת" }],
      teamMembers: [{ id: "therapist-1", name: "גננת" }],
    });
    expect(file.subarray(0, 2).toString()).toBe("PK");
    expect(file.length).toBeGreaterThan(500);
  });
});
