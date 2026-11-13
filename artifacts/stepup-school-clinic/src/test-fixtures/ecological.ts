import { vi } from "vitest";
import type { EcoContribution, EcoTransport, EcoWorkspace } from "@workspace/stepup-catalog/ecological-types";

const content = { answers: {}, notes: {}, environmentAnswers: {}, environmentNotes: {}, domainEvidence: {} };
const contribution = (id: string, author: string, profession: string, version: number): EcoContribution => ({
  id, organization_id: "org", child_id: "c1", school_year: "2025-2026", period: "mid",
  author_id: author, author_name: "x", profession, version, created_at: "2026-01-01T10:00:00Z", content,
});

export function ecoFixture(over: Partial<EcoWorkspace> = {}): EcoWorkspace {
  return {
    manager: false, canContribute: true, profession: "גננת", currentUserId: "u1", organizationId: "org",
    child: { name: "נועה", age: 5 },
    questionnaire: { profession_key: "kindergarten_teacher", profession: "גננת", title: "שאלון גננת", version: 1,
      sections: [{ section_id: "s1", section_title: "כללי", fields: [{ id: "f1", label: "תיאור", type: "textarea", required: false }] }] },
    domains: [], environments: [{ id: "env_a", label: "חצר" }], configVersion: 1, plans: [], progress: [], overarchingGoals: [],
    contributions: [
      contribution("other-role", "u1", "ריפוי בעיסוק", 7),
      contribution("other-author", "u2", "גננת", 9),
      contribution("mine", "u1", "גננת", 2),
    ],
    team: [{ id: "u1", name: "גננת", profession: "גננת", teacher: true }],
    ...over,
  };
}

export function fixtureTransport(ws: EcoWorkspace): EcoTransport {
  return {
    load: vi.fn(async () => ws), mutate: vi.fn(async () => ({ ok: true as const })), download: vi.fn(async () => {}),
    sendDelivery: vi.fn(async (planId) => ({ id: "delivery", planId, status: "sent" as const, sentAt: null, expiresAt: "", attemptCount: 1 })),
    revokeDelivery: vi.fn(async (planId) => ({ id: "delivery", planId, status: "revoked" as const, sentAt: null, expiresAt: "", attemptCount: 1 })),
  };
}

