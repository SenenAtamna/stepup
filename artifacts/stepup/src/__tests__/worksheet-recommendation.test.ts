import { describe, expect, it } from "vitest";
import type { Child, Session } from "@/lib/models";
import {
  isWorksheetProfileComplete,
  recommendWorksheetFromProfile,
} from "@/lib/worksheet-recommendation";
import { getWorksheetProfessionModule } from "@workspace/stepup-catalog/worksheet-professions";

function child(overrides: Record<string, unknown> = {}) {
  return {
    id: "synthetic-child-id",
    name: "Synthetic Child Name",
    age: 5,
    sensoryStatus: "תקין",
    motorGrossStatus: "תקין",
    motorFineStatus: "נדרש תרגול",
    socialStatus: "",
    cognitiveStatus: "",
    adlStatus: "",
    yearlyGoals: [],
    ...overrides,
  } as unknown as Child;
}

describe("profile-driven worksheet recommendation", () => {
  it("requires age and three functional status fields, not a goal or a session", () => {
    expect(isWorksheetProfileComplete(child({ yearlyGoals: [], motorFineNotes: "" }))).toBe(true);
    expect(isWorksheetProfileComplete(child({ age: null }))).toBe(false);
    expect(isWorksheetProfileComplete(child({
      sensoryStatus: "",
      motorGrossStatus: "",
      motorFineStatus: "",
    }))).toBe(false);
  });

  it("uses profile cues to choose a fitting activity without requiring a linked goal", () => {
    const result = recommendWorksheetFromProfile({
      child: child({
        yearlyGoals: [],
        cognitiveNotes: "מסלול ומעקב חזותי",
      }),
      profession: "occupational_therapy",
      sessions: [],
    });
    expect(result?.templateId).toBe("maze-garden");
  });

  it("uses session and goal-progress context only when available", () => {
    const childWithGoal = child({
      yearlyGoals: [{
        id: "synthetic-goal-id",
        description: "מיון והתאמת צורות",
        category: "הבחנה חזותית",
        status: "in_progress",
      }],
      cognitiveNotes: "",
      motorFineNotes: "",
    });
    const recentSession = {
      id: "synthetic-session-id",
      date: "2026-11-25",
      therapist_id: "current-therapist",
      observations: { workedGoalIds: ["synthetic-goal-id"], note: "תרגול מיון צורות" },
    } as unknown as Session;
    const result = recommendWorksheetFromProfile({
      child: childWithGoal,
      profession: "occupational_therapy",
      sessions: [recentSession],
      now: new Date("2026-11-26T12:00:00.000Z"),
    });
    expect(result?.templateId).toBeTruthy();
    expect(getWorksheetProfessionModule("occupational_therapy")?.templateIds)
      .toContain(result?.templateId);
    expect(JSON.stringify(result)).not.toContain("Synthetic Child Name");
    expect(JSON.stringify(result)).not.toContain("מיון והתאמת צורות");
  });

  it("prioritizes current ILA goals over conflicting profile cues without requiring child yearlyGoals", () => {
    const childWithoutSavedGoals = child({
      yearlyGoals: [],
      motorFineNotes: "מוטוריקה עדינה ואחיזת עיפרון",
      cognitiveNotes: "מסלול ומעקב חזותי",
    });
    const planGoals = [{
      id: "ila-sequencing-goal",
      description: "יתכנן וישלים רצף חזותי",
      category: "תכנון וארגון",
      profession: "ריפוי בעיסוק",
      status: "in_progress" as const,
      sourceLabel: "תל״א אישית",
    }];
    const result = recommendWorksheetFromProfile({
      child: childWithoutSavedGoals,
      profession: "occupational_therapy",
      approvedGoals: planGoals,
      sessions: [],
    });

    expect(result?.goalAligned).toBe(true);
    expect(["cut-paste-pattern", "maze-garden"]).toContain(result?.templateId);
  });

  it("ignores achieved or other-profession ILA goals and falls back to the current profile", () => {
    const result = recommendWorksheetFromProfile({
      child: child({
        yearlyGoals: [],
        cognitiveNotes: "מסלול ומעקב חזותי",
      }),
      profession: "occupational_therapy",
      approvedGoals: [{
        id: "other-profession-goal",
        description: "תרגול אוצר מילים",
        category: "אוצר מילים",
        profession: "קלינאות תקשורת",
        status: "in_progress",
      }, {
        id: "completed-goal",
        description: "רצף חזותי",
        category: "תכנון וארגון",
        profession: "ריפוי בעיסוק",
        status: "achieved",
      }],
      sessions: [],
    });

    expect(result?.goalAligned).toBe(false);
    expect(result?.templateId).toBe("maze-garden");
  });

  it("prioritizes an explicitly selected goal over an unrelated interest template", () => {
    const childWithGoal = child({
      yearlyGoals: [{
        id: "fine-motor-goal",
        description: "ישפר אחיזת עיפרון ותיאום עין־יד",
        status: "in_progress",
      }],
      motorFineNotes: "",
      cognitiveNotes: "",
    });
    const result = recommendWorksheetFromProfile({
      child: childWithGoal,
      profession: "occupational_therapy",
      sessions: [],
      explicitGoalId: "fine-motor-goal",
      explicitInterestId: "dinosaurs",
    });
    expect(result?.templateId).toBe("cut-paste-shapes");
  });

  it.each([
    "occupational_therapy",
    "speech_language_pathology",
    "physical_therapy",
    "emotional_therapy",
    "behavior_analysis",
    "special_education",
    "kindergarten_teacher",
  ])("keeps recommendations inside the %s template set", (profession) => {
    const result = recommendWorksheetFromProfile({
      child: child({ yearlyGoals: [] }),
      profession,
      sessions: [],
    });
    expect(result).not.toBeNull();
    expect(getWorksheetProfessionModule(profession)?.templateIds).toContain(result?.templateId);
  });
});
