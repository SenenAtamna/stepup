// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import GuidedQuestionnaire from "@/components/GuidedQuestionnaire";
import { getProfessionFormConfig } from "@/utils/profession-form-config";

afterEach(() => {
  cleanup();
});

function renderQuestionnaire(onBeforeNavigate = vi.fn(async () => true)) {
  const domains = getProfessionFormConfig("קלינאות תקשורת").domains.slice(0, 2);
  render(
    <GuidedQuestionnaire
      domains={domains}
      professionLabel="קלינאות תקשורת"
      isOptionSelected={() => false}
      isQuestionAnswered={() => false}
      onToggleOption={vi.fn()}
      getNote={() => ""}
      onNoteChange={vi.fn()}
      onBeforeNavigate={onBeforeNavigate}
    />,
  );
  return { domains, onBeforeNavigate };
}

describe("guided child-profile questionnaire", () => {
  it("resumes at the first domain with unanswered questions", async () => {
    const domains = getProfessionFormConfig("קלינאות תקשורת").domains.slice(0, 2);
    const answered = new Set(domains[0].questions.map((question) => question.id));

    render(
      <GuidedQuestionnaire
        domains={domains}
        professionLabel="קלינאות תקשורת"
        isOptionSelected={() => false}
        isQuestionAnswered={(question) => answered.has(question.id)}
        onToggleOption={vi.fn()}
        getNote={() => ""}
        onNoteChange={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeTruthy();
    });
    expect(screen.getByText(`תחום 2 מתוך ${domains.length}`)).toBeTruthy();
  });

  it("resumes within a partially answered domain instead of treating missing answers as negative", async () => {
    const domains = getProfessionFormConfig("קלינאות תקשורת").domains.slice(0, 2);
    const answered = new Set([domains[0].questions[0].id]);

    render(
      <GuidedQuestionnaire
        domains={domains}
        professionLabel="קלינאות תקשורת"
        isOptionSelected={() => false}
        isQuestionAnswered={(question) => answered.has(question.id)}
        onToggleOption={vi.fn()}
        getNote={() => ""}
        onNoteChange={vi.fn()}
      />,
    );

    expect(screen.getByTestId(`guided-questionnaire-domain-${domains[0].id}`)).toBeTruthy();
    expect(screen.getByText(`תחום 1 מתוך ${domains.length}`)).toBeTruthy();
  });

  it("opens the completed review state when every domain has saved answers", async () => {
    const domains = getProfessionFormConfig("קלינאות תקשורת").domains.slice(0, 2);
    const answered = new Set(domains.flatMap((domain) => domain.questions.map((question) => question.id)));

    render(
      <GuidedQuestionnaire
        domains={domains}
        professionLabel="קלינאות תקשורת"
        isOptionSelected={() => false}
        isQuestionAnswered={(question) => answered.has(question.id)}
        onToggleOption={vi.fn()}
        getNote={() => ""}
        onNoteChange={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("guided-questionnaire-finished")).toBeTruthy();
    });
    expect(screen.getByText(/נענו .* מתוך .* שאלות/)).toBeTruthy();
  });

  it("shows one functional area at a time and saves before continuing", async () => {
    const { domains, onBeforeNavigate } = renderQuestionnaire();

    expect(screen.getByTestId(`guided-questionnaire-domain-${domains[0].id}`)).toBeTruthy();
    expect(screen.queryByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeNull();
    expect(screen.getByText(`תחום 1 מתוך ${domains.length}`)).toBeTruthy();

    fireEvent.click(screen.getByTestId("guided-questionnaire-next"));

    await waitFor(() => {
      expect(screen.getByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeTruthy();
    });
    expect(onBeforeNavigate).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toContain("ההתקדמות נשמרה");
  });

  it("allows a therapist to skip a domain", async () => {
    const { domains } = renderQuestionnaire();

    fireEvent.click(screen.getByTestId("guided-questionnaire-skip"));

    await waitFor(() => {
      expect(screen.getByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeTruthy();
    });
  });

  it("stays on the current domain when saving fails", async () => {
    const onBeforeNavigate = vi.fn(async () => false);
    const { domains } = renderQuestionnaire(onBeforeNavigate);

    fireEvent.click(screen.getByTestId("guided-questionnaire-next"));

    await waitFor(() => expect(onBeforeNavigate).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId(`guided-questionnaire-domain-${domains[0].id}`)).toBeTruthy();
    expect(screen.queryByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeNull();
  });
});
