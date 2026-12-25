// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import GuidedQuestionnaire from "@/components/GuidedQuestionnaire";
import ClinicalDomainSelectionCard from "@/components/ClinicalDomainSelectionCard";
import {
  APP_PROFESSIONS,
  getProfessionFormConfig,
  resolveVisibleDomainQuestions,
} from "@/utils/profession-form-config";
import { displayClinicalText } from "@/utils/goal-bank";
import {
  getCategoryNote,
  getCategoryQuestionNote,
  getQuestionNote,
  getQuestionNotesText,
  setCategoryNote,
  setCategoryQuestionNote,
  setQuestionNote,
  setQuestionNotesText,
} from "@/utils/questionnaire-storage";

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

function setViewport(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  Object.defineProperty(document.documentElement, "clientWidth", {
    configurable: true,
    value: width,
  });
  window.dispatchEvent(new Event("resize"));
}

function typeWithSpaceKeydowns(
  input: HTMLTextAreaElement,
  text: string,
): KeyboardEvent[] {
  let value = "";
  const spaceEvents: KeyboardEvent[] = [];
  for (const character of text) {
    if (character === " ") {
      const event = new KeyboardEvent("keydown", {
        key: " ",
        code: "Space",
        bubbles: true,
        cancelable: true,
      });
      fireEvent(input, event);
      spaceEvents.push(event);
    }
    value += character;
    fireEvent.change(input, { target: { value } });
  }
  return spaceEvents;
}

describe("guided child-profile questionnaire", () => {
  it("expands domain subtopics in the selection card without toggling the domain", () => {
    const domain = getProfessionFormConfig("קלינאות תקשורת").domains[0];
    const onToggle = vi.fn();

    render(
      <ClinicalDomainSelectionCard
        domain={domain}
        checked={false}
        onToggle={onToggle}
        testId={`domain-${domain.id}`}
      />,
    );

    fireEvent.click(screen.getByTestId(`domain-${domain.id}-preview-toggle`));

    expect(screen.getByTestId(`domain-${domain.id}-subtopics`).textContent)
      .toContain(displayClinicalText(domain.questions[0].text));
    expect(screen.getByTestId(`domain-${domain.id}`).getAttribute("data-state"))
      .toBe("unchecked");
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("shows only three diagnosis-focus questions until the extra-questions button is used", () => {
    const baseDomain = getProfessionFormConfig("ריפוי בעיסוק").domains[0];
    const questions = Array.from({ length: 4 }, (_, index) => ({
      id: `ot_test_dx_${index + 1}`,
      text: `שאלת מיקוד אבחנה ${index + 1}`,
      answerType: "multiple" as const,
      storageKey: baseDomain.notesStorageKey,
      options: ["עצמאי/ת", "עם תמיכה", "לא נצפה"],
      diagnosisClusters: ["adhd_executive"] as const,
    }));
    const domain = { ...baseDomain, id: "test_diagnosis_focus", questions };

    render(
      <GuidedQuestionnaire
        domains={[domain]}
        professionLabel="ריפוי בעיסוק"
        ageYears={9}
        diagnosis="אבחנה רשמית: ADHD"
        diagnosisStatus="confirmed"
        profession="occupational_therapist"
        isOptionSelected={() => false}
        isQuestionAnswered={() => false}
        onToggleOption={vi.fn()}
        getNote={() => ""}
        onNoteChange={vi.fn()}
        getQuestionNote={() => ""}
        onQuestionNoteChange={vi.fn()}
      />,
    );

    expect(screen.getByText("שאלת מיקוד אבחנה 1")).toBeTruthy();
    expect(screen.getByText("שאלת מיקוד אבחנה 3")).toBeTruthy();
    expect(screen.queryByText("שאלת מיקוד אבחנה 4")).toBeNull();
    const showMore = screen.getByRole("button", {
      name: "הצג שאלות מיקוד נוספות (1)",
    });
    fireEvent.click(showMore);
    expect(screen.getByText("שאלת מיקוד אבחנה 4")).toBeTruthy();
  });

  it("offers concrete clinical prompts for both domain and question expansions", () => {
    const domain = getProfessionFormConfig("קלינאות תקשורת").domains[0];
    const onNoteChange = vi.fn();

    render(
      <GuidedQuestionnaire
        domains={[domain]}
        professionLabel="קלינאות תקשורת"
        isOptionSelected={() => false}
        isQuestionAnswered={() => false}
        onToggleOption={vi.fn()}
        getNote={() => ""}
        onNoteChange={onNoteChange}
        getQuestionNote={() => ""}
        onQuestionNoteChange={vi.fn()}
      />,
    );

    expect(screen.getByText("הרחבה והערות קליניות לתחום")).toBeTruthy();
    fireEvent.click(screen.getByTestId(`guided-question-note-toggle-${domain.questions[0].id}`));
    expect(screen.getByText("הרחבה קלינית לשאלה 1 (לא חובה)")).toBeTruthy();
    fireEvent.click(screen.getByTestId(`guided-domain-note-heading-${domain.id}-0`));
    expect(onNoteChange).toHaveBeenCalledWith(
      domain,
      0,
      "רמת תיווך ועצמאות: ",
    );
  });

  it("accepts a saved note as completion evidence for a selected domain", async () => {
    const domain = getProfessionFormConfig("קלינאות תקשורת").domains[0];

    function NoteCompletionHarness() {
      const [note, setNote] = React.useState("");
      return (
        <GuidedQuestionnaire
          domains={[domain]}
          professionLabel="קלינאות תקשורת"
          isOptionSelected={() => false}
          isQuestionAnswered={() => false}
          isDomainComplete={() => Boolean(note.trim())}
          onToggleOption={vi.fn()}
          getNote={() => note}
          onNoteChange={(_domain, _index, value) => setNote(value)}
        />
      );
    }

    render(<NoteCompletionHarness />);
    fireEvent.change(screen.getByTestId(`guided-domain-note-${domain.id}`), {
      target: { value: "תצפית קצרה בתחום" },
    });

    expect(screen.getByTestId("guided-questionnaire-domain-step-" + domain.id).textContent)
      .toContain("✓");
    fireEvent.click(screen.getByTestId("guided-questionnaire-next"));
    expect(await screen.findByRole("heading", { name: "הושלמו כל התחומים שנבחרו" }))
      .toBeTruthy();
    expect(screen.getByTestId("guided-questionnaire-answer-progress").textContent)
      .toContain("0");
    expect(screen.getByTestId("guided-questionnaire-finished").textContent)
      .toContain("הושלמו 1 מתוך 1 תחומים שנבחרו");
  });

  it.each(["private", "organization"] as const)(
    "retains typed spaces in %s domain and question notes",
    (profileType) => {
      const domain = getProfessionFormConfig("קלינאות תקשורת").domains[0];
      const question = domain.questions[0];
      const noteText = "צריך הפסקות תנועה קצרות בין מטלות";

      function ProfileNoteHarness() {
        const [storedNotes, setStoredNotes] = React.useState("");
        const isPrivateProfile = profileType === "private";

        return (
          <GuidedQuestionnaire
            domains={[domain]}
            professionLabel="קלינאות תקשורת"
            isOptionSelected={() => false}
            isQuestionAnswered={() => false}
            onToggleOption={vi.fn()}
            getNote={() => isPrivateProfile
              ? getCategoryNote(storedNotes, "speech_language_pathologist", domain.id, true)
              : getQuestionNotesText(storedNotes)}
            onNoteChange={(_domain, _index, value) => {
              setStoredNotes((current) => isPrivateProfile
                ? setCategoryNote(
                    current,
                    "speech_language_pathologist",
                    domain.id,
                    value,
                    true,
                  )
                : setQuestionNotesText(current, value));
            }}
            getQuestionNote={(_domain, currentQuestion) => isPrivateProfile
              ? getCategoryQuestionNote(
                  storedNotes,
                  "speech_language_pathologist",
                  domain.id,
                  true,
                  currentQuestion.id,
                )
              : getQuestionNote(storedNotes, currentQuestion.id)}
            onQuestionNoteChange={(_domain, currentQuestion, value) => {
              setStoredNotes((current) => isPrivateProfile
                ? setCategoryQuestionNote(
                    current,
                    "speech_language_pathologist",
                    domain.id,
                    true,
                    currentQuestion.id,
                    currentQuestion.text,
                    value,
                  )
                : setQuestionNote(
                    current,
                    currentQuestion.id,
                    currentQuestion.text,
                    value,
                  ));
            }}
          />
        );
      }

      render(<ProfileNoteHarness />);

      const domainNote = screen.getByTestId(`guided-domain-note-${domain.id}`) as HTMLTextAreaElement;
      const domainSpaceEvents = typeWithSpaceKeydowns(domainNote, noteText);
      expect(domainNote.value).toBe(noteText);
      expect(domainSpaceEvents.length).toBe(5);
      expect(domainSpaceEvents.every((event) => !event.defaultPrevented)).toBe(true);

      fireEvent.click(screen.getByTestId(`guided-question-note-toggle-${question.id}`));
      const questionNote = screen.getByTestId(
        `guided-question-note-${question.id}`,
      ) as HTMLTextAreaElement;
      const questionSpaceEvents = typeWithSpaceKeydowns(questionNote, noteText);
      expect(questionNote.value).toBe(noteText);
      expect(questionSpaceEvents.length).toBe(5);
      expect(questionSpaceEvents.every((event) => !event.defaultPrevented)).toBe(true);
    },
  );

  it("keeps each question number in its card and accepts an optional question note", () => {
    const domain = getProfessionFormConfig("קלינאות תקשורת").domains[0];
    const question = domain.questions[0];
    const onQuestionNoteChange = vi.fn();

    render(
      <GuidedQuestionnaire
        domains={[domain]}
        professionLabel="קלינאות תקשורת"
        isOptionSelected={() => false}
        isQuestionAnswered={() => false}
        onToggleOption={vi.fn()}
        getNote={() => ""}
        onNoteChange={vi.fn()}
        getQuestionNote={() => ""}
        onQuestionNoteChange={onQuestionNoteChange}
      />,
    );

    const fieldset = screen
      .getByTestId(`guided-questionnaire-domain-${domain.id}`)
      .querySelector("fieldset");
    expect(fieldset?.contains(fieldset?.querySelector("legend") || null)).toBe(true);
    expect(fieldset?.querySelector("legend [aria-hidden='true']")?.textContent).toBe("1");
    expect(fieldset?.querySelector("legend")?.textContent).toContain(
      displayClinicalText(question.text),
    );

    expect(screen.queryByTestId(`guided-question-note-${question.id}`)).toBeNull();
    fireEvent.click(screen.getByTestId(`guided-question-note-toggle-${question.id}`));
    fireEvent.change(screen.getByTestId(`guided-question-note-${question.id}`), {
      target: { value: "הערה מתוך תצפית" },
    });
    expect(onQuestionNoteChange).toHaveBeenCalledWith(
      domain,
      question,
      "הערה מתוך תצפית",
    );
    fireEvent.click(screen.getByTestId(`guided-question-note-toggle-${question.id}`));
    expect(screen.queryByTestId(`guided-question-note-${question.id}`)).toBeNull();
  });

  it.each(
    APP_PROFESSIONS.flatMap((profession) =>
      [360, 430].map((width) => ({ ...profession, width })),
    ),
  )(
    "keeps every $label questionnaire readable and navigable at $widthpx",
    async ({ key, label, width }) => {
      setViewport(width);
      const { domains } = getProfessionFormConfig(key);
      const ageYears = 9;
      const diagnosis = "ADHD";
      const diagnosisStatus = "confirmed" as const;
      const onBeforeNavigate = vi.fn(async () => true);
      const onToggleOption = vi.fn();
      const onNoteChange = vi.fn();
      const longNote = "הערה ארוכה לדוגמה עם פירוט על הצלחה ותמיכה לילד/ה. ".repeat(8);
      const { container } = render(
        <GuidedQuestionnaire
          domains={domains}
          professionLabel={label}
          ageYears={ageYears}
          diagnosis={diagnosis}
          diagnosisStatus={diagnosisStatus}
          profession={key}
          isOptionSelected={() => false}
          isQuestionAnswered={() => false}
          onToggleOption={onToggleOption}
          getNote={() => longNote}
          onNoteChange={onNoteChange}
          onBeforeNavigate={onBeforeNavigate}
        />,
      );

      expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("1");
      for (let domainIndex = 0; domainIndex < domains.length; domainIndex += 1) {
        const domain = domains[domainIndex];
        const panel = screen.getByTestId(`guided-questionnaire-domain-${domain.id}`);
        const visibilityOptions = {
          ageYears,
          diagnosis,
          diagnosisStatus,
          profession: key,
        };
        const initiallyVisible = resolveVisibleDomainQuestions(
          domain,
          visibilityOptions,
        );
        expect(panel.className).toMatch(/min-w-0/);
        expect(panel.querySelectorAll("fieldset")).toHaveLength(
          initiallyVisible.questions.length,
        );

        if (initiallyVisible.hiddenDiagnosisQuestionsCount > 0) {
          const showMore = screen.getByTestId(
            `guided-questionnaire-show-more-diagnosis-${domain.id}`,
          );
          expect(showMore.textContent).toContain(
            String(initiallyVisible.hiddenDiagnosisQuestionsCount),
          );
          fireEvent.click(showMore);
        }

        const visibleQuestionsAfterExpansion = resolveVisibleDomainQuestions(
          domain,
          { ...visibilityOptions, showAllDiagnosisQuestions: true },
        ).questions.map(({ question }) => question);
        expect(panel.querySelectorAll("fieldset")).toHaveLength(
          visibleQuestionsAfterExpansion.length,
        );
        expect(panel.querySelectorAll("legend")).toHaveLength(
          visibleQuestionsAfterExpansion.length,
        );
        visibleQuestionsAfterExpansion.forEach((question, questionIndex) => {
          const fieldset = panel.querySelectorAll("fieldset")[questionIndex];
          const legend = fieldset.querySelector("legend");
          const optionLabels = fieldset.querySelectorAll("label");
          expect(legend?.textContent).toContain(displayClinicalText(question.text));
          expect(legend?.className).toMatch(/overflow-wrap:anywhere/);
          expect(optionLabels).toHaveLength(question.options.length);
          for (const optionLabel of optionLabels) {
            expect(optionLabel.textContent?.trim()).not.toBe("");
            expect(optionLabel.className).toMatch(/min-h-12/);
            expect(optionLabel.className).toMatch(/w-full/);
            expect(optionLabel.className).toMatch(/min-w-0/);
          }
          question.options.forEach((option) =>
            expect(fieldset.textContent).toContain(displayClinicalText(option)),
          );
        });
        expect(panel.querySelector(".grid")?.className).toMatch(/grid-cols-1/);
        const notes = screen.getByLabelText("הרחבה מסכמת לתחום (לא חובה)");
        expect(notes).toHaveProperty("value", longNote);
        expect(notes.className).toMatch(/w-full/);
        expect(notes.className).toMatch(/min-w-0/);

        if (domainIndex === 0) {
          const next = screen.getByTestId("guided-questionnaire-next");
          expect(next.className).toMatch(/w-full/);
          fireEvent.click(next);
          await waitFor(() =>
            expect(
              screen.getByTestId(`guided-questionnaire-domain-${domains[1].id}`),
            ).toBeTruthy(),
          );
          fireEvent.click(screen.getByTestId("guided-questionnaire-previous"));
          await waitFor(() =>
            expect(
              screen.getByTestId(`guided-questionnaire-domain-${domains[0].id}`),
            ).toBeTruthy(),
          );
        }

        const isLastDomain = domainIndex === domains.length - 1;
        fireEvent.click(screen.getByTestId("guided-questionnaire-skip"));
        if (isLastDomain) {
          await waitFor(() =>
            expect(screen.getByTestId("guided-questionnaire-finished")).toBeTruthy(),
          );
        } else {
          await waitFor(() =>
            expect(
              screen.getByTestId(`guided-questionnaire-domain-${domains[domainIndex + 1].id}`),
            ).toBeTruthy(),
          );
        }
      }

      expect(onBeforeNavigate).toHaveBeenCalledTimes(domains.length + 2);
      expect(onToggleOption).not.toHaveBeenCalled();
      expect(onNoteChange).not.toHaveBeenCalled();
      expect(container.querySelector('[data-testid="guided-questionnaire-finished"]')).toBeTruthy();
    },
  );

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

  it("provides a sticky domain stepper and a visible domain-note expansion field", async () => {
    const domains = getProfessionFormConfig("קלינאות תקשורת").domains.slice(0, 2);
    const onBeforeNavigate = vi.fn(async () => true);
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

    const stepper = screen.getByTestId("guided-questionnaire-domain-stepper");
    expect(stepper.className).toMatch(/sticky/);
    const noteArea = screen.getByTestId(`guided-domain-note-${domains[0].id}`);
    expect(noteArea.parentElement?.className).not.toContain("hidden");

    fireEvent.click(screen.getByTestId(`guided-questionnaire-domain-step-${domains[1].id}`));
    await waitFor(() => expect(screen.getByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeTruthy());
    expect(onBeforeNavigate).toHaveBeenCalledOnce();
  });

  it("autosaves an answer and shows the persisted status", async () => {
    const domain = getProfessionFormConfig("קלינאות תקשורת").domains[0];
    const onAutoSave = vi.fn(async () => true as const);
    render(
      <GuidedQuestionnaire
        domains={[domain]}
        professionLabel="קלינאות תקשורת"
        isOptionSelected={() => false}
        isQuestionAnswered={() => false}
        onToggleOption={vi.fn()}
        getNote={() => ""}
        onNoteChange={vi.fn()}
        onAutoSave={onAutoSave}
      />,
    );

    fireEvent.click(screen.getByTestId(`guided-question-option-${domain.questions[0].id}-0`));
    await waitFor(() => expect(onAutoSave).toHaveBeenCalledOnce(), { timeout: 3000 });
    expect(screen.getByTestId("guided-questionnaire-autosave-status").textContent).toBe("נשמר אוטומטית");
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
    expect(screen.getByTestId("guided-questionnaire-answer-progress").textContent)
      .toContain(String(answered.size));
    for (const domain of domains) {
      expect(
        screen.getByTestId(`guided-questionnaire-review-domain-${domain.id}`).textContent,
      ).toContain("הושלם");
    }
    fireEvent.click(screen.getByTestId(`guided-questionnaire-review-domain-${domains[1].id}`));
    expect(screen.getByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeTruthy();
    expect(screen.getByText(`תחום 2 מתוך ${domains.length}`)).toBeTruthy();
  });

  it("shows which domains still need answers in the review summary", async () => {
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

    expect(screen.getByTestId("guided-questionnaire-answer-progress").textContent).toContain(
      `1 מתוך ${domains.reduce((count, item) => count + item.questions.length, 0)}`,
    );
    fireEvent.click(screen.getByTestId("guided-questionnaire-skip"));
    fireEvent.click(screen.getByTestId("guided-questionnaire-skip"));

    await waitFor(() => expect(screen.getByTestId("guided-questionnaire-finished")).toBeTruthy());
    expect(screen.getByTestId(`guided-questionnaire-review-domain-${domains[0].id}`).textContent)
      .toContain(`1/${domains[0].questions.length} נענו`);
    expect(screen.getByTestId(`guided-questionnaire-review-domain-${domains[1].id}`).textContent)
      .toContain(`0/${domains[1].questions.length} נענו`);
    expect(screen.getByTestId("guided-questionnaire-finished").textContent).toContain("סיכום הפרופיל");
  });

  it("returns to review after saving an area without turning unanswered questions into findings", async () => {
    const domains = getProfessionFormConfig("קלינאות תקשורת").domains.slice(0, 2);
    const isQuestionAnswered = vi.fn(() => false);
    const onToggleOption = vi.fn();
    const onBeforeNavigate = vi.fn(async () => true);

    render(
      <GuidedQuestionnaire
        domains={domains}
        professionLabel="קלינאות תקשורת"
        isOptionSelected={() => false}
        isQuestionAnswered={isQuestionAnswered}
        onToggleOption={onToggleOption}
        getNote={() => ""}
        onNoteChange={vi.fn()}
        onBeforeNavigate={onBeforeNavigate}
      />,
    );

    fireEvent.click(screen.getByTestId("guided-questionnaire-skip"));
    await waitFor(() => {
      expect(screen.getByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("guided-questionnaire-skip"));
    await waitFor(() => {
      expect(screen.getByTestId("guided-questionnaire-finished")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId(`guided-questionnaire-review-domain-${domains[0].id}`));
    expect(screen.getByTestId(`guided-questionnaire-domain-${domains[0].id}`)).toBeTruthy();
    fireEvent.click(screen.getByTestId("guided-questionnaire-return-to-review"));

    await waitFor(() => {
      expect(screen.getByTestId("guided-questionnaire-finished")).toBeTruthy();
    });
    expect(
      screen.getByText(
        new RegExp(
          `נענו\\s*0\\s*מתוך\\s*${domains.reduce((count, domain) => count + domain.questions.length, 0)}\\s*שאלות`,
        ),
      ),
    ).toBeTruthy();
    expect(onBeforeNavigate).toHaveBeenCalledTimes(3);
    expect(isQuestionAnswered).toHaveBeenCalled();
    expect(onToggleOption).not.toHaveBeenCalled();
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

  it("announces the active domain and progress after next, previous, and skip", async () => {
    const { domains } = renderQuestionnaire();
    const announcement = screen.getByTestId("guided-questionnaire-announcement");
    const progress = screen.getByRole("progressbar");
    expect(announcement.getAttribute("role")).toBe("status");
    expect(announcement.getAttribute("aria-live")).toBeNull();
    expect(announcement.getAttribute("aria-atomic")).toBe("true");
    expect(
      screen.getByTestId("guided-questionnaire").querySelectorAll('[role="status"], [role="alert"]'),
    ).toHaveLength(1);

    const next = screen.getByTestId("guided-questionnaire-next");
    next.focus();
    fireEvent.click(next);
    await waitFor(() => {
      expect(announcement.textContent).toContain(`תחום 2 מתוך ${domains.length}`);
      expect(announcement.textContent).toContain(domains[1].label);
    });
    expect(progress.getAttribute("aria-valuetext")).toContain(`תחום 2 מתוך ${domains.length}`);
    expect(document.activeElement).toBe(next);

    const previous = screen.getByTestId("guided-questionnaire-previous");
    previous.focus();
    fireEvent.click(previous);
    await waitFor(() => {
      expect(announcement.textContent).toContain(`תחום 1 מתוך ${domains.length}`);
      expect(announcement.textContent).toContain(domains[0].label);
    });
    expect(document.activeElement).toBe(previous);

    const skip = screen.getByTestId("guided-questionnaire-skip");
    skip.focus();
    fireEvent.click(skip);
    await waitFor(() => {
      expect(announcement.textContent).toContain(`תחום 2 מתוך ${domains.length}`);
      expect(announcement.textContent).toContain(domains[1].label);
    });
    expect(document.activeElement).toBe(skip);

    fireEvent.click(skip);
    await waitFor(() => {
      expect(screen.getByTestId("guided-questionnaire-finished")).toBeTruthy();
      expect(document.activeElement).toBe(
        screen.getByTestId("guided-questionnaire-finished").querySelector("h4"),
      );
    });
    expect(announcement.textContent).toBe("ההתקדמות נשמרה.");
    expect(announcement.textContent).not.toContain("השאלון הסתיים");
    expect(progress.getAttribute("aria-valuetext")).toContain("הגעת לסיכום");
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
    expect(screen.getByRole("alert").textContent).toContain("לא הצלחנו לשמור");
    expect(screen.getByRole("alert").textContent).toContain(`תחום 1 מתוך ${domains.length}`);
    expect(screen.getByRole("alert").getAttribute("aria-live")).toBeNull();
    expect(screen.getByRole("alert").getAttribute("aria-atomic")).toBe("true");
    expect(
      screen.getByTestId("guided-questionnaire").querySelectorAll('[role="status"], [role="alert"]'),
    ).toHaveLength(1);
  });
});
