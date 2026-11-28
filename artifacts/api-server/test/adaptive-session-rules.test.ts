import { describe, expect, it } from "vitest";
import {
  canUseOrganizationGoalForProfession,
  deriveAdaptiveAdjustment,
} from "../src/lib/adaptive-session-rules";

describe("adaptive session progression rules", () => {
  it("raises difficulty and reduces support after an achieved goal", () => {
    expect(deriveAdaptiveAdjustment("achieved", "partial", "standard")).toMatchObject({
      support: "independent",
      difficulty: "challenge",
    });
  });

  it("keeps the current levels and proposes a varied activity during progress", () => {
    expect(deriveAdaptiveAdjustment("in_progress", "partial", "standard")).toMatchObject({
      support: "partial",
      difficulty: "standard",
    });
  });

  it("lowers difficulty and increases support when more practice is needed", () => {
    expect(deriveAdaptiveAdjustment("needs_more_practice", "partial", "standard")).toMatchObject({
      support: "full",
      difficulty: "foundation",
    });
  });

  it("does not move beyond the supported difficulty or support bounds", () => {
    expect(deriveAdaptiveAdjustment("achieved", "full", "challenge")).toMatchObject({
      support: "partial",
      difficulty: "challenge",
    });
    expect(deriveAdaptiveAdjustment("needs_more_practice", "independent", "foundation")).toMatchObject({
      support: "partial",
      difficulty: "foundation",
    });
  });
});

describe("organization goal profession isolation", () => {
  it("allows only goals with a matching declared profession", () => {
    expect(canUseOrganizationGoalForProfession({
      declaredProfessionKey: "occupational_therapy",
      currentProfessionKey: "occupational_therapy",
      ownerTherapistId: "therapist-a",
      createdBy: "therapist-a",
      currentTherapistId: "therapist-b",
    })).toBe(true);
    expect(canUseOrganizationGoalForProfession({
      declaredProfessionKey: "speech_language_pathology",
      currentProfessionKey: "occupational_therapy",
      ownerTherapistId: "therapist-a",
      createdBy: "therapist-a",
      currentTherapistId: "therapist-a",
    })).toBe(false);
  });

  it("uses unqualified organization goals only for their author and owner", () => {
    expect(canUseOrganizationGoalForProfession({
      currentProfessionKey: "occupational_therapy",
      ownerTherapistId: "therapist-a",
      createdBy: "therapist-a",
      currentTherapistId: "therapist-a",
    })).toBe(true);
    expect(canUseOrganizationGoalForProfession({
      currentProfessionKey: "occupational_therapy",
      ownerTherapistId: "therapist-a",
      createdBy: "therapist-a",
      currentTherapistId: "therapist-b",
    })).toBe(false);
  });
});
