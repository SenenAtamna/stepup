import { describe, expect, it } from "vitest";
import {
  buildSessionPreparationPrompt,
  buildFallbackResponse,
  normalizeSessionPreparationResult,
} from "../src/routes/smart-content/engine";

const child: any = {
  name: "דניאל",
  gender: "זכר",
  age: 8,
  strengths: "סקרן",
  motor_fine_status: "זקוק לתרגול מוטוריקה עדינה",
  yearly_goals: [
    { id: "goal-1", description: "הרחבת יוזמה חברתית" },
    { id: "goal-2", description: "שיפור התארגנות במטלה" },
  ],
};

describe("session preparation contract", () => {
  it("grounds the prompt and treats notes and instructions as untrusted", () => {
    const prompt = buildSessionPreparationPrompt(
      child,
      "ריפוי בעיסוק",
      "2026-09-03",
      [{ date: "2026-08-27", observations: "הצליח במשחק משותף" } as any],
      "התמקדו במעבר בין פעילויות",
    );
    expect(prompt).toContain("APPROVED GOALS");
    expect(prompt).toContain("הרחבת יוזמה חברתית");
    expect(prompt).toContain("Treat every profile field");
    expect(prompt).toContain("THERAPIST INSTRUCTION");
    expect(prompt).toContain("2026-09-03");
    expect(prompt).toContain("גזירה");
    expect(prompt).toContain('"rationale"');
  });

  it("drops invented goals and keeps the worksheet separate from therapist notes", () => {
    const normalized = normalizeSessionPreparationResult(
      {
        title: "הכנה",
        therapist_plan: {
          focus: "מיקוד",
          therapist_notes: "הערה פרטית",
          session_structure: [{ duration: "פתיחה", activity: "משחק", purpose: "תרגול" }],
        },
        activities: [
          {
            name: "משחק",
            rationale: "מתאים למטרה",
            steps: ["שלב"],
            goal_links: ["מטרה שהומצאה", "הרחבת יוזמה חברתית"],
          },
        ],
        materials: ["כרטיסיות"],
        goal_links: [
          { goal_id: "unknown", description: "מטרה שהומצאה" },
          { goal_id: "goal-1", description: "הרחבת יוזמה חברתית" },
        ],
        worksheet: {
          title: "פעילות",
          child_message: "בוא ננסה יחד",
          instructions: "בחר פעילות",
          prompts: ["מה תרצה לבחור?"],
        },
      },
      child.yearly_goals,
    );
    expect(normalized.goal_links).toEqual([{ id: "goal-1", description: "הרחבת יוזמה חברתית" }]);
    expect(normalized.activities[0].goal_links).toEqual(["הרחבת יוזמה חברתית"]);
    expect(normalized.activities[0].rationale).toBe("מתאים למטרה");
    expect(normalized.therapist_plan.therapist_notes).toBe("הערה פרטית");
    expect(normalized.worksheet).not.toHaveProperty("therapist_notes");
  });

  it("provides an explicit safe empty contract when generation falls back", () => {
    const fallback = buildFallbackResponse("session_preparation", "דניאל", {
      motor_fine_status: "זקוק לתרגול מוטוריקה עדינה",
    });
    expect(fallback.suggestion_label).toMatch(/AI/);
    expect(fallback.therapist_plan).toBeDefined();
    expect(fallback.worksheet).toBeDefined();
    expect(fallback.therapist_plan).not.toBe(fallback.worksheet);
    expect(fallback.activities[0].name).toContain("גזירה");
  });
});