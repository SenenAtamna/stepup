// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const { mockUpdate, mockRecommend } = vi.hoisted(() => ({ mockUpdate: vi.fn(), mockRecommend: vi.fn() }));

vi.stubGlobal("ResizeObserver", class {
  observe() {}
  unobserve() {}
  disconnect() {}
});
vi.mock("@/lib/supabase", () => ({ supabase: { from: vi.fn(() => ({ update: mockUpdate })) } }));
vi.mock("@/lib/api-client", () => ({ invokeApi: vi.fn(async () => ({ data: null, error: null })) }));
vi.mock("@/lib/smartContent", () => ({ fetchGoalRecommendations: mockRecommend }));
vi.mock("@/utils/toast", () => ({ showError: vi.fn(), showSuccess: vi.fn() }));

import EditChildDialog from "@/components/EditChildDialog";
import { Child } from "@/lib/models";
import { goalRecommendationGateMessage } from "@/lib/goal-recommendation-gate";
import { getProfessionFormConfig } from "@/utils/profession-form-config";
// The server's real gate, fed with exactly what the dialog writes to the child row.
import { evaluateGoalRecommendationGate } from "../../../api-server/src/lib/clinical-domain-selection";

const SPECIAL_EDUCATION = "חינוך מיוחד";
const DOMAIN_LABELS = [
  "ויסות רגשי",
  "למידה והשתתפות אקדמית",
  "התנהגות, יוזמה ועצמאות",
  "עיבוד וויסות חושי",
];
const domainsFor = (profession: string, labels: string[]) => labels.map((label) => {
  const domain = getProfessionFormConfig(profession).domains.find((item) => item.label?.includes(label));
  if (!domain) throw new Error(`missing domain ${label}`);
  return domain;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function openDialog(profession: string, age: number | null = 7) {
  mockUpdate.mockReturnValue({ eq: vi.fn(async () => ({ error: null })) });
  mockRecommend.mockResolvedValue({ recommendations: [] });
  const child = new Child({
    id: "contract-child",
    name: "ילד בדיקה",
    gender: "זכר",
    age,
    therapist_id: "contract-therapist",
    created_at: "2026-01-01T00:00:00.000Z",
    yearly_goals: [],
    schedule: [],
  });
  render(<EditChildDialog child={child} therapistProfession={profession} onSuccess={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "מילוי פרופיל ילד" }));
}

function selectDomains(ids: string[]) {
  fireEvent.click(screen.getByTestId("edit-child-next-domains"));
  ids.forEach((id) => fireEvent.click(screen.getByTestId(`edit-child-domain-toggle-${id}`)));
  fireEvent.click(screen.getByTestId("edit-child-next-questionnaire"));
}

const step = (id: string) => screen.getByTestId(`guided-questionnaire-domain-step-${id}`);
const saveButton = () => screen.getByTestId("edit-child-save-profile-goals") as HTMLButtonElement;

async function saveAndEvaluate(profession: string) {
  fireEvent.click(saveButton());
  await waitFor(() => expect(mockRecommend).toHaveBeenCalled());
  // The last write: moving between domains also autosaves.
  return evaluateGoalRecommendationGate(mockUpdate.mock.calls.at(-1)![0], profession);
}

describe("questionnaire UI and server gate agree", () => {
  it("accepts the four special-education domains that show as completed", async () => {
    const domains = domainsFor(SPECIAL_EDUCATION, DOMAIN_LABELS);
    openDialog(SPECIAL_EDUCATION);
    selectDomains(domains.map((domain) => domain.id));
    for (const domain of domains) {
      fireEvent.click(step(domain.id));
      // The first question the therapist actually sees at this age.
      fireEvent.click((await screen.findByTestId(`guided-questionnaire-domain-${domain.id}`))
        .querySelector('[data-testid^="guided-question-option-"]')!);
    }
    domains.forEach((domain) => expect(step(domain.id).textContent).toContain("✓"));

    const gate = await saveAndEvaluate(SPECIAL_EDUCATION);

    expect(gate.rejection).toBeNull();
    expect(gate.selectedDomainIds).toEqual(domains.map((domain) => domain.id));
  }, 20_000);

  it("accepts motor function completed only through a fine-motor question", async () => {
    const profession = "ריפוי בעיסוק";
    const [domain] = domainsFor(profession, ["תפקוד מוטורי"]);
    const question = domain.questions.find((item) => item.storageKey === "motor_fine")!;
    openDialog(profession);
    selectDomains([domain.id]);
    fireEvent.click(screen.getByTestId(`guided-question-option-${question.id}-0`));
    expect(step(domain.id).textContent).toContain("✓");

    const gate = await saveAndEvaluate(profession);

    expect(gate.rejection).toBeNull();
    expect(mockUpdate.mock.calls.at(-1)![0].motor_gross_status).toBeFalsy();
  }, 20_000);

  it("does not complete domains from the three summary fields alone", () => {
    const domains = domainsFor(SPECIAL_EDUCATION, DOMAIN_LABELS);
    const ids = domains.map((domain) => domain.id);
    openDialog(SPECIAL_EDUCATION);
    selectDomains(ids);
    const summaries = { background: "רקע", strengths: "חוזקות", adaptations: "התאמות" };
    for (const [field, value] of Object.entries(summaries)) {
      fireEvent.change(screen.getByTestId(`edit-child-${field}`), { target: { value } });
    }

    ids.forEach((id) => expect(step(id).textContent).not.toContain("✓"));
    expect(saveButton().disabled).toBe(true);

    const gate = evaluateGoalRecommendationGate(
      { age: 7, ...summaries, sensory_notes: `[stepup:selected-domains:v1] ${ids.join(",")}` },
      SPECIAL_EDUCATION,
    );
    expect(gate.rejection?.missingDomainIds).toEqual(ids);
    const message = goalRecommendationGateMessage(
      { ...gate.rejection!, code: "selected_profile_domains_incomplete" },
      Object.fromEntries(domains.map((domain, index) => [domain.id, DOMAIN_LABELS[index]])),
    );
    expect(message).toBe(
      `עדיין חסר מענה או הערה ב: ${DOMAIN_LABELS.join(", ")}. בחרו תחום בסרגל השאלון כדי להשלים אותו.`,
    );
  }, 20_000);

  it("keeps a missing age empty, explains it, and lets it be typed in", () => {
    openDialog(SPECIAL_EDUCATION, null);
    const age = screen.getByTestId("edit-child-age") as HTMLInputElement;

    expect(age.value).toBe("");
    expect(age.readOnly).toBe(false);
    expect(screen.getByTestId("edit-child-age-error").textContent).toContain("חסר גיל תקין");
    expect(screen.getByTestId("edit-child-age-error").textContent).not.toContain("תחום");

    fireEvent.click(screen.getByTestId("edit-child-next-domains"));
    expect(screen.queryByTestId("edit-child-domain-selection")).toBeNull();

    fireEvent.change(age, { target: { value: "6" } });
    fireEvent.click(screen.getByTestId("edit-child-next-domains"));
    expect(screen.getByTestId("edit-child-domain-selection")).toBeTruthy();
  });
});
