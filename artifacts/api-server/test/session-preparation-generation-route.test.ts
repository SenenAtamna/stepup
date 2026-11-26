import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  selectClinicalDecisionEngineKnowledge,
} from "../src/routes/smart-content/engine";

const fixtures = vi.hoisted(() => ({
  aiContent: JSON.stringify({ activities: [{ name: "עבודה על כוח גזירה" }] }),
  child: {
    id: "child-1",
    name: "דניאל",
    gender: "זכר",
    age: 8,
    motor_fine_notes: "קושי באחיזת מספריים",
    yearly_goals: [{
      id: "goal-1",
      description: "ישפר אחיזת מספריים",
      category: "מוטוריקה עדינה",
      status: "in_progress",
    }],
    schedule: null,
  } as any,
  profile: null as { profession?: string } | null,
  insertedRows: [] as any[],
  queryCounts: {} as Record<string, number>,
  insertError: null as { message: string } | null,
  providerFailure: false,
}));

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  OPENAI_API_KEY_ENV: "AI_INTEGRATIONS_OPENAI_API_KEY",
  getOpenAIFastModel: () => "fast-model",
  getOpenAIQualityModel: () => "quality-model",
  pingOpenAI: async () => ({ ok: true }),
  openai: {
    chat: {
      completions: {
        create: async () => {
          if (fixtures.providerFailure) throw new Error("simulated provider outage");
          return { choices: [{ message: { content: fixtures.aiContent } }] };
        },
      },
    },
  },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({}),
}));

function makeSupabaseFixture() {
  return {
    from(table: string) {
      const query: any = { table, action: "select" };
      const count = () => {
        fixtures.queryCounts[table] = (fixtures.queryCounts[table] || 0) + 1;
      };
      query.select = () => query;
      query.eq = () => query;
      query.order = () => query;
      query.limit = () => query;
      query.not = () => query;
      query.insert = (rows: any[]) => {
        query.action = "insert";
        fixtures.insertedRows.push(...rows);
        return query;
      };
      query.single = async () => {
        count();
        return { data: table === "children" ? fixtures.child : null, error: null };
      };
      query.maybeSingle = async () => {
        count();
        if (table === "profiles") return { data: fixtures.profile, error: null };
        if (table === "system_settings") return { data: null, error: null };
        if (table === "session_preparations") {
          return {
            data: fixtures.insertedRows.at(-1)
              ? { id: fixtures.insertedRows.at(-1).id }
              : null,
            error: null,
          };
        }
        return { data: null, error: null };
      };
      query.then = (resolve: (value: any) => unknown, reject: (error: unknown) => unknown) =>
        Promise.resolve()
          .then(() => {
            count();
            return resolve({
              data: table === "sessions" || table === "child_files" ? [] : null,
              error: table === "session_preparations" && query.action === "insert"
                ? fixtures.insertError
                : null,
            });
          })
          .catch(reject);
      return query;
    },
  };
}

import { executeSmartContent } from "../src/routes/smart-content";

describe("session preparation generation route", () => {
  beforeEach(() => {
    fixtures.child = {
      id: "child-1",
      name: "דניאל",
      gender: "זכר",
      age: 8,
      motor_fine_notes: "קושי באחיזת מספריים",
      yearly_goals: [{
        id: "goal-1",
        description: "ישפר אחיזת מספריים",
        category: "מוטוריקה עדינה",
        status: "in_progress",
      }],
      schedule: null,
    };
    fixtures.profile = null;
    fixtures.aiContent = JSON.stringify({ activities: [{ name: "עבודה על כוח גזירה" }] });
    fixtures.insertedRows = [];
    fixtures.queryCounts = {};
    fixtures.insertError = null;
    fixtures.providerFailure = false;
  });

  it("saves an approved-goal preparation with blank options and no scheduled session", async () => {
    fixtures.child.age = "8";
    const knowledge = selectClinicalDecisionEngineKnowledge(
      fixtures.child as any,
      "occupational_therapy",
      [],
    );
    fixtures.aiContent = JSON.stringify({
      activities: [{ name: knowledge.domains[0].activities[0].name }],
    });

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "occupational_therapy",
        sessionDate: "2026-11-26",
        targetGoalId: "goal-1",
        therapistInstruction: "",
        quickThemeInterest: "",
        difficultyScaffoldingLevel: "",
      },
    );

    expect(result.status).toBe(200);
    expect(result.payload.success).toBe(true);
    expect(result.payload.data.goal_links).toEqual([
      { id: "goal-1", description: "ישפר אחיזת מספריים" },
    ]);
    expect(result.payload.data.activities[0].goal_links).toEqual(["ישפר אחיזת מספריים"]);
    expect(fixtures.queryCounts.sessions).toBe(1);
    expect(fixtures.insertedRows).toHaveLength(1);
    expect(fixtures.insertedRows[0]).toMatchObject({
      session_id: null,
      session_date: "2026-11-26",
      therapist_instruction: "",
      generation_metadata: {
        selected_goal_id: "goal-1",
        quick_theme_interest: null,
        difficulty_scaffolding_level: null,
      },
    });
  });

  it("uses authenticated profession and birth-date age for a goalless private-style child", async () => {
    fixtures.profile = { profession: "קלינאות תקשורת" };
    fixtures.child = {
      id: "private-child-1",
      name: "Synthetic child",
      gender: "לא צוין",
      age: null,
      date_of_birth: "2023-11-26",
      yearly_goals: [],
      schedule: null,
    };
    fixtures.aiContent = JSON.stringify({ activities: [], goal_links: [] });

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "private-child-1",
        // Deliberately conflicting client value: authenticated profile wins.
        profession: "occupational_therapy",
        sessionDate: "2026-11-27",
        noGoalSelected: true,
        therapistInstruction: "",
      },
    );

    expect(result.status).toBe(200);
    expect(result.payload.data.goal_links).toEqual([]);
    expect(result.payload.data.activities).toHaveLength(1);
    expect(result.payload.data.activities[0].goal_links).toEqual([]);
    expect(result.payload.data.activities[0].knowledge_domain_id).toMatch(
      /^speech_language_pathology_slp-/,
    );
    expect(fixtures.insertedRows).toHaveLength(1);
    expect(fixtures.insertedRows[0].goal_links).toEqual([]);
    expect(JSON.stringify(fixtures.insertedRows[0])).not.toContain("2023-11-26");
  });

  it("saves an age-matched kindergarten preparation from kindergarten-only templates", async () => {
    fixtures.child = {
      ...fixtures.child,
      age: "5",
      yearly_goals: [{
        id: "kindergarten-goal",
        description: "ישתתף ברצף פעילות מובנית בגן",
        category: "השתתפות בגן",
        status: "in_progress",
      }],
    };
    const knowledge = selectClinicalDecisionEngineKnowledge(
      fixtures.child as any,
      "kindergarten_teacher",
      [],
    );
    expect(knowledge.professionKey).toBe("kindergarten_teacher");
    expect(knowledge.domains.every((domain) =>
      domain.domain_id.startsWith("kindergarten_"),
    )).toBe(true);
    fixtures.aiContent = JSON.stringify({
      activities: [{ name: knowledge.domains[0].activities[0].name }],
    });

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "kindergarten_teacher",
        sessionDate: "2026-11-26",
        targetGoalId: "kindergarten-goal",
        therapistInstruction: "",
      },
    );

    expect(result.status).toBe(200);
    expect(result.payload.success).toBe(true);
    expect(result.payload.data.activities[0].name).toBe(
      knowledge.domains[0].activities[0].name,
    );
    expect(fixtures.insertedRows).toHaveLength(1);
    expect(fixtures.insertedRows[0].activities[0].knowledge_domain_id).toMatch(
      /^kindergarten_/,
    );
  });

  it("rejects an unsupported model activity without persisting it", async () => {
    fixtures.aiContent = JSON.stringify({ activities: [{ name: "פעילות לא מאושרת" }] });

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "ריפוי בעיסוק",
        sessionDate: "2026-11-26",
        targetGoalId: "goal-1",
      },
    );

    expect(result.status).toBe(503);
    expect(result.payload.code).toBe("session_preparation_contract_unsupported_activity");
    expect(result.payload.error).toContain("אינה מופיעה בידע המקצועי המסונן");
    expect(fixtures.insertedRows).toEqual([]);
  });

  it("does not borrow kindergarten activities outside their supported age range", async () => {
    fixtures.aiContent = JSON.stringify({ activities: [] });
    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "גננת",
        sessionDate: "2026-11-26",
        targetGoalId: "goal-1",
      },
    );

    expect(result.status).toBe(503);
    expect(result.payload.code).toBe("session_preparation_contract_no_supported_activities");
    expect(result.payload.error).toContain("לא נמצאה במאגר המאושר");
    expect(fixtures.insertedRows).toEqual([]);
  });

  it("saves a selected-goal preparation from a sparse profile without a matching skill or scheduled session", async () => {
    const previousChild = fixtures.child;
    const goal = {
      id: "goal-opaque",
      description: "יתקדם במיומנות שנבחרה בתוכנית",
      category: "מטרה אישית",
      status: "in_progress",
    };
    fixtures.child = {
      id: "child-1",
      name: "דניאל",
      gender: "זכר",
      age: 8,
      yearly_goals: [goal],
      schedule: null,
    };
    try {
      const knowledge = selectClinicalDecisionEngineKnowledge(
        fixtures.child,
        "ריפוי בעיסוק",
        [],
        goal,
      );
      expect(knowledge.domains.length).toBeGreaterThan(0);
      expect(knowledge.domains.every((domain) => domain.matched_triggers.length === 0)).toBe(true);
      fixtures.aiContent = JSON.stringify({ activities: [] });

      const result = await executeSmartContent(
        makeSupabaseFixture(),
        { id: "therapist-1" },
        {
          type: "session_preparation",
          childId: "child-1",
          profession: "ריפוי בעיסוק",
          sessionDate: "2026-11-26",
          targetGoalId: goal.id,
          therapistInstruction: "",
        },
      );

      expect(result.status).toBe(200);
      expect(result.payload.data.goal_links).toEqual([
        { id: goal.id, description: goal.description },
      ]);
      expect(result.payload.data.activities).toHaveLength(1);
      expect(result.payload.data.activities[0].rationale).toContain("יש לבדוק התאמה למטרה");
      expect(fixtures.insertedRows).toHaveLength(1);
      expect(fixtures.insertedRows[0]).toMatchObject({
        session_id: null,
        session_date: "2026-11-26",
        therapist_instruction: "",
        generation_metadata: {
          selected_goal_id: goal.id,
          used_fallback: true,
          activity_selection_fallback: true,
        },
      });
    } finally {
      fixtures.child = previousChild;
    }
  });

  it("accepts omitted optional inputs and reports a save failure separately", async () => {
    const knowledge = selectClinicalDecisionEngineKnowledge(
      fixtures.child as any,
      "ריפוי בעיסוק",
      [],
    );
    fixtures.aiContent = JSON.stringify({
      activities: [{ name: knowledge.domains[0].activities[0].name }],
    });
    fixtures.insertError = { message: "simulated database write failure" };

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "ריפוי בעיסוק",
        sessionDate: "2026-11-26",
        targetGoalId: "goal-1",
      },
    );

    expect(result.status).toBe(500);
    expect(result.payload.code).toBe("save_failed");
    expect(result.payload.error).toContain("לא ניתן היה לשמור");
    expect(result.payload.error).not.toContain("תל");
    expect(fixtures.insertedRows).toHaveLength(1);
  });

  it("returns a provider-specific recovery response without saving", async () => {
    fixtures.providerFailure = true;

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "ריפוי בעיסוק",
        sessionDate: "2026-11-26",
        targetGoalId: "goal-1",
      },
    );

    expect(result.status).toBe(503);
    expect(result.payload.code).toBe("session_preparation_provider_failure");
    expect(result.payload.error).toContain("אינו זמין כרגע");
    expect(fixtures.insertedRows).toEqual([]);
  });

  it("distinguishes an invalid selected goal before calling the model", async () => {
    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "ריפוי בעיסוק",
        sessionDate: "2026-11-26",
        targetGoalId: "removed-goal",
      },
    );

    expect(result.status).toBe(422);
    expect(result.payload.code).toBe("session_preparation_goal_invalid");
    expect(fixtures.queryCounts.system_settings).toBe(1);
    expect(fixtures.insertedRows).toEqual([]);
  });
});
