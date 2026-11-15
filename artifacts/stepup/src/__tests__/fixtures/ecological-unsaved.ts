import { emptyEcoContext, type EcoWorkspace, type EcoTransport } from "@workspace/stepup-catalog/ecological-types";

export function ecoFixture(): EcoWorkspace {
  return {
    currentUserId: "fixture-user", organizationId: "fixture-org", manager: true, canContribute: true, profession: "גננת",
    questionnaire: { profession_key: "teacher", profession: "גננת", title: "שאלון בדיקה", version: 1,
      sections: [{ section_id: "notes", section_title: "תצפית", fields: [] }] },
    child: { name: "ילד בדיקה", age: 5 }, domains: [], environments: [{ id: "yard", label: "חצר" }], overarchingGoals: [], configVersion: 1, team: [],
    contributions: [{ id: "source1", author_id: "other", author_name: "צוות בדיקה", profession: "גננת", version: 1,
      organization_id: "fixture-org", child_id: "fixture-child", school_year: "2026", period: "beginning", created_at: "2026-01-01",
      content: { answers: {}, notes: {}, environmentAnswers: {}, environmentNotes: {}, domainEvidence: {} } }],
    plans: [{ id: "plan1", version: 1, status: "draft", school_year: "2026", period: "beginning",
      author_name: "צוות בדיקה", created_at: "2026-01-01", content: { schemaVersion: 1, configVersion: 1,
        context: emptyEcoContext(), goals: [], candidates: [], sources: [], environments: [], child: { name: "ילד בדיקה", age: 5 }, gaps: [] } }],
  };
}
export function ecoFixtureTransport(): EcoTransport {
  const ws = ecoFixture();
  return {
    load: async () => structuredClone(ws),
    mutate: async (_year, _period, input) => {
      if (input.action === "draft") return { content: { ...ws.plans[0].content, sources: [],
        educationalSettingType: "special_ed_kindergarten",
        environments: [{ id: "yard", label: "חצר" }],
        candidates: [
          { id: "candidate1", profession: "גננת", domainId: "d1", domainLabel: "השתתפות במשחק בחצר", goal: "ישתתף במשחק משותף בחצר",
            activity: "משחק בתורות", materials: "ציוד משחק", adaptations: [], source: "fixture", ageMin: 3, ageMax: 6,
            evidenceContributionIds: ["source1"], environments: ["yard"], objectives: ["יצטרף למשחק לאחר הזמנה"], indicators: ["ב־4 מתוך 5 הזדמנויות"] },
          { id: "objective1", profession: "גננת", domainId: "d1", domainLabel: "השתתפות במשחק בחצר", goal: "יצטרף למשחק לאחר הזמנה",
            activity: "", materials: "", adaptations: [], source: "fixture", ageMin: 3, ageMax: 6, evidenceContributionIds: ["source1"] },
        ],
      }, expectedVersion: 1 };
      return { ok: true };
    },
    download: async () => {},
    sendDelivery: async (planId) => ({
      id: "delivery-fixture", planId, status: "sent", sentAt: "2026-11-13T00:00:00Z",
      expiresAt: "2026-11-20T00:00:00Z", attemptCount: 1,
    }),
    revokeDelivery: async (planId) => ({
      id: "delivery-fixture", planId, status: "revoked", sentAt: null,
      expiresAt: "2026-11-20T00:00:00Z", attemptCount: 1,
    }),
  };
}
