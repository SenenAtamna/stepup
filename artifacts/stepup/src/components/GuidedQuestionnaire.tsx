import React, { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, CircleHelp, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { appendClinicalNoteHeading } from "@/utils/questionnaire-storage";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  resolveVisibleDomainQuestions,
  type DomainSection,
  type FormQuestion,
} from "@/utils/profession-form-config";
import { displayClinicalText, displayDomainLabel } from "@/utils/goal-bank";
import type { DiagnosisStatus } from "@/utils/diagnosis";

type GuidedQuestionnaireProps = {
  domains: readonly DomainSection[];
  professionLabel: string;
  isOptionSelected: (question: FormQuestion, option: string) => boolean;
  isQuestionAnswered: (question: FormQuestion) => boolean;
  isDomainComplete?: (domain: DomainSection, index: number) => boolean;
  onToggleOption: (question: FormQuestion, option: string) => void;
  getNote: (domain: DomainSection, index: number) => string;
  onNoteChange: (domain: DomainSection, index: number, value: string) => void;
  getQuestionNote?: (domain: DomainSection, question: FormQuestion) => string;
  ageYears?: number | null;
  diagnosis?: unknown;
  diagnosisStatus?: DiagnosisStatus;
  profession?: string;
  suppressDiagnosisFocus?: boolean;
  onQuestionNoteChange?: (
    domain: DomainSection,
    question: FormQuestion,
    value: string,
  ) => void;
  renderDomainNotice?: (domain: DomainSection, index: number) => React.ReactNode;
  onBeforeNavigate?: () => Promise<boolean | "skipped">;
  onAutoSave?: () => Promise<boolean | "skipped">;
  inputsDisabled?: boolean;
  navigationDisabled?: boolean;
  focusDomainId?: string | null;
  onFocusDomainHandled?: () => void;
};

export default function GuidedQuestionnaire({
  domains,
  professionLabel,
  isOptionSelected,
  isQuestionAnswered,
  isDomainComplete,
  onToggleOption,
  getNote,
  onNoteChange,
  getQuestionNote,
  onQuestionNoteChange,
  ageYears,
  diagnosis,
  diagnosisStatus,
  profession,
  suppressDiagnosisFocus = false,
  renderDomainNotice,
  onBeforeNavigate,
  onAutoSave,
  inputsDisabled = false,
  navigationDisabled = false,
  focusDomainId = null,
  onFocusDomainHandled,
}: GuidedQuestionnaireProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const [returnToReview, setReturnToReview] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [saveFailed, setSaveFailed] = useState(false);
  const [expandedQuestionNotes, setExpandedQuestionNotes] = useState<Record<string, boolean>>({});
  const [showAllDiagnosisQuestionsByDomain, setShowAllDiagnosisQuestionsByDomain] =
    useState<Record<string, boolean>>({});
  const [autoSaveState, setAutoSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const hasInteracted = useRef(false);
  const autoSaveCallback = useRef(onAutoSave);
  const autoSaveTimer = useRef<number | null>(null);
  const autoSaveVersion = useRef(0);
  const autoSaveInFlight = useRef(false);
  const focusDomainHeading = useRef(false);
  const focusFinishedHeading = useRef(false);
  const lastFocusedDomainId = useRef<string | null>(null);
  const domainHeadingRef = useRef<HTMLHeadingElement>(null);
  const finishedHeadingRef = useRef<HTMLHeadingElement>(null);
  const idPrefix = useId();
  const resolvedDomains = domains.map((sourceDomain) => {
    const resolved = resolveVisibleDomainQuestions(sourceDomain, {
      ageYears,
      diagnosis,
      diagnosisStatus,
      profession,
      suppressDiagnosisFocus,
      isQuestionAnswered,
      hasSavedQuestionNote: (question) =>
        Boolean(getQuestionNote?.(sourceDomain, question)?.trim()),
      showAllDiagnosisQuestions: showAllDiagnosisQuestionsByDomain[sourceDomain.id] === true,
    });
    return {
      domain: {
        ...sourceDomain,
        questions: resolved.questions.map((entry) => entry.question),
      },
      resolved,
    };
  });
  const visibleDomains = resolvedDomains.map(({ domain: visibleDomain }) => visibleDomain);
  const activeDomainResolution = resolvedDomains[activeIndex];
  const domain = activeDomainResolution?.domain;
  const domainComplete = (item: DomainSection, index: number) =>
    isDomainComplete?.(item, index)
      ?? item.questions.every((question) => isQuestionAnswered(question));
  const firstUnfinishedIndex = visibleDomains.findIndex((item, index) =>
    !domainComplete(item, index),
  );

  autoSaveCallback.current = onAutoSave;

  useEffect(() => () => {
    if (autoSaveTimer.current !== null) window.clearTimeout(autoSaveTimer.current);
  }, []);

  useEffect(() => {
    if (visibleDomains.length === 0) return;
    if (hasInteracted.current) return;
    if (firstUnfinishedIndex < 0) {
      setFinished(true);
      return;
    }
    setFinished(false);
    setActiveIndex(firstUnfinishedIndex);
  }, [visibleDomains, firstUnfinishedIndex]);

  useEffect(() => {
    if (focusDomainHeading.current) {
      focusDomainHeading.current = false;
      domainHeadingRef.current?.focus();
    }
  }, [activeIndex, finished]);

  useEffect(() => {
    if (!focusDomainId || focusDomainId === lastFocusedDomainId.current) return;
    const index = visibleDomains.findIndex((item) => item.id === focusDomainId);
    if (index < 0) return;
    lastFocusedDomainId.current = focusDomainId;
    hasInteracted.current = true;
    setFinished(false);
    focusDomainHeading.current = true;
    setActiveIndex(index);
    onFocusDomainHandled?.();
  }, [focusDomainId, visibleDomains, onFocusDomainHandled]);

  useEffect(() => {
    if (finished && focusFinishedHeading.current) {
      focusFinishedHeading.current = false;
      finishedHeadingRef.current?.focus();
    }
  }, [finished]);

  if (!domain || visibleDomains.length === 0) return null;

  const totalQuestions = visibleDomains.reduce((total, item) => total + item.questions.length, 0);
  const answeredQuestions = visibleDomains.reduce(
    (total, item) => total + item.questions.filter(isQuestionAnswered).length,
    0,
  );
  const currentAnswered = domain.questions.filter(isQuestionAnswered).length;
  const progress = finished ? 100 : ((activeIndex + 1) / visibleDomains.length) * 100;
  const completedDomains = visibleDomains.filter((item, index) => domainComplete(item, index)).length;
  const isFullyAnswered = completedDomains === visibleDomains.length;
  const hiddenDiagnosisQuestionsCount =
    activeDomainResolution?.resolved.hiddenDiagnosisQuestionsCount ?? 0;

  const describeDomain = (index: number) => {
    const target = visibleDomains[index];
    if (!target) return "השאלון הסתיים.";
    return `תחום ${index + 1} מתוך ${visibleDomains.length}: ${displayDomainLabel(target.label || target.id)}.`;
  };
  const announceSaveFailure = () => {
    setSaved(false);
    setSaveFailed(true);
    setAutoSaveState("error");
    setAnnouncement(`לא הצלחנו לשמור את ההתקדמות. נשארת ב${describeDomain(activeIndex)} נסו שוב.`);
  };

  const queueAutoSave = (version: number, delay = 650) => {
    if (!onAutoSave || inputsDisabled) return;
    if (autoSaveTimer.current !== null) window.clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = window.setTimeout(async () => {
      if (autoSaveInFlight.current) {
        queueAutoSave(version, 350);
        return;
      }
      const save = autoSaveCallback.current;
      if (!save) return;
      autoSaveInFlight.current = true;
      setIsSaving(true);
      setAutoSaveState("saving");
      try {
        const result = await save();
        if (result === false) throw new Error("שמירה נכשלה");
        if (version === autoSaveVersion.current) {
          const wasPersisted = result === true;
          setSaved(wasPersisted);
          setSaveFailed(false);
          setAutoSaveState(wasPersisted ? "saved" : "idle");
        } else {
          queueAutoSave(autoSaveVersion.current);
        }
      } catch {
        if (version === autoSaveVersion.current) {
          announceSaveFailure();
        } else {
          queueAutoSave(autoSaveVersion.current);
        }
      } finally {
        autoSaveInFlight.current = false;
        setIsSaving(false);
      }
    }, delay);
  };

  const cancelQueuedAutoSave = () => {
    if (autoSaveTimer.current !== null) {
      window.clearTimeout(autoSaveTimer.current);
      autoSaveTimer.current = null;
    }
  };

  const moveTo = async (nextIndex: number) => {
    if (isSaving || navigationDisabled) return;
    cancelQueuedAutoSave();
    hasInteracted.current = true;
    setIsSaving(true);
    setAnnouncement("");
    setSaveFailed(false);
    try {
      let didSave = false;
      if (onBeforeNavigate) {
        const result = await onBeforeNavigate();
        if (result === false) {
          announceSaveFailure();
          return;
        }
        didSave = result === true;
        setSaved(didSave);
        setAutoSaveState(didSave ? "saved" : "idle");
      } else {
        setSaved(false);
        setAutoSaveState("idle");
      }
      if (nextIndex >= visibleDomains.length) {
        focusFinishedHeading.current = true;
        setFinished(true);
        setReturnToReview(false);
        setAnnouncement(didSave ? "ההתקדמות נשמרה." : "");
      } else {
        const targetIndex = Math.max(0, nextIndex);
        setActiveIndex(targetIndex);
        setAnnouncement(
          didSave
            ? `ההתקדמות נשמרה. ${describeDomain(targetIndex)}`
            : describeDomain(targetIndex),
        );
      }
    } catch {
      announceSaveFailure();
    } finally {
      setIsSaving(false);
    }
  };

  const saveAndReturnToReview = async () => {
    if (isSaving || navigationDisabled) return;
    cancelQueuedAutoSave();
    setIsSaving(true);
    setAnnouncement("");
    setSaveFailed(false);
    try {
      let didSave = false;
      if (onBeforeNavigate) {
        const result = await onBeforeNavigate();
        if (result === false) {
          announceSaveFailure();
          return;
        }
        didSave = result === true;
        setSaved(didSave);
        setAutoSaveState(didSave ? "saved" : "idle");
      } else {
        setSaved(false);
        setAutoSaveState("idle");
      }
      focusFinishedHeading.current = true;
      setFinished(true);
      setReturnToReview(false);
      setAnnouncement(didSave ? "ההתקדמות נשמרה." : "");
    } catch {
      announceSaveFailure();
    } finally {
      setIsSaving(false);
    }
  };

  const clearSaved = () => {
    hasInteracted.current = true;
    setSaved(false);
    setAnnouncement("");
    setSaveFailed(false);
    setAutoSaveState("idle");
    if (onAutoSave) {
      const version = ++autoSaveVersion.current;
      queueAutoSave(version);
    }
  };

  return (
    <section
      className="guided-questionnaire min-w-0 w-full max-w-full space-y-4 overflow-x-clip border-t pt-4 md:pt-6"
      dir="rtl"
      aria-label={`שאלון פרופיל מקצועי — ${professionLabel}`}
      data-testid="guided-questionnaire"
    >
      <p
        className="sr-only"
        role={saveFailed ? "alert" : "status"}
        aria-atomic="true"
        data-testid="guided-questionnaire-announcement"
      >
        {announcement}
      </p>
      <div className="space-y-2">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <h3 className="min-w-0 break-words font-bold text-slate-900 text-sm md:text-base [overflow-wrap:anywhere]">
            שאלון תפקוד — {professionLabel}
          </h3>
          {!finished && (
            <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              תחום {activeIndex + 1} מתוך {visibleDomains.length}
            </span>
          )}
        </div>
        <div
          className="h-2 overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-label="התקדמות בשאלון"
          aria-valuemin={0}
          aria-valuemax={visibleDomains.length}
          aria-valuenow={finished ? visibleDomains.length : activeIndex + 1}
          aria-valuetext={
            finished
                ? `הגעת לסיכום, הושלמו ${completedDomains} מתוך ${visibleDomains.length} תחומים`
              : describeDomain(activeIndex)
          }
        >
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="text-xs leading-5 text-slate-500">
          עונים לפי מה שנצפה בפועל. בכל תחום שנבחר נדרש לפחות מענה אחד או הערה. ההתקדמות נשמרת במעבר בין התחומים.
        </p>
        <p className="text-xs font-medium text-slate-600" data-testid="guided-questionnaire-answer-progress">
          {answeredQuestions} מתוך {totalQuestions} שאלות נענו · {completedDomains} מתוך {visibleDomains.length} תחומים הושלמו
        </p>
      </div>
      {!finished && (
        <nav
          aria-label="מעבר מהיר בין תחומי השאלון"
          className="sticky top-0 z-20 flex w-full min-w-0 max-w-full gap-2 overflow-x-auto overscroll-x-contain border-y border-slate-100 bg-white/95 px-1 py-2 backdrop-blur md:static md:flex-wrap md:overflow-visible md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-0"
          data-testid="guided-questionnaire-domain-stepper"
        >
          {visibleDomains.map((item, index) => {
            const domainAnswered = item.questions.filter(isQuestionAnswered).length;
            const isComplete = domainComplete(item, index);
            const isActive = index === activeIndex;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? "step" : undefined}
                aria-label={`${displayDomainLabel(item.label || item.id)}: ${domainAnswered} מתוך ${item.questions.length} תשובות${isComplete ? ", הושלם" : ""}`}
                onClick={() => {
                  if (isActive) return;
                  focusDomainHeading.current = true;
                  void moveTo(index);
                }}
                disabled={isSaving || navigationDisabled}
                className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-colors ${
                  isActive
                    ? "border-primary bg-primary text-primary-foreground"
                    : isComplete
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-white text-slate-700"
                }`}
                data-testid={`guided-questionnaire-domain-step-${item.id}`}
              >
                <span>{displayDomainLabel(item.label || item.id)}</span>
                <span className="shrink-0 text-[10px] opacity-80">
                  {isComplete ? "✓" : `${domainAnswered}/${item.questions.length}`}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {finished ? (
        <div
          className={`rounded-2xl border p-4 ${
            isFullyAnswered
              ? "border-emerald-100 bg-emerald-50/70"
              : "border-amber-200 bg-amber-50/70"
          }`}
          data-testid="guided-questionnaire-finished"
        >
          <div className="flex items-start gap-3">
            {isFullyAnswered ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            ) : (
              <CircleHelp className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <h4
                ref={finishedHeadingRef}
                tabIndex={-1}
                className={`font-bold ${isFullyAnswered ? "text-emerald-950" : "text-amber-950"}`}
              >
                  {isFullyAnswered
                   ? isDomainComplete ? "הושלמו כל התחומים שנבחרו" : "השלמת את כל השאלות"
                  : "סיכום הפרופיל"}
              </h4>
              <p className={`text-sm leading-6 ${isFullyAnswered ? "text-emerald-900" : "text-amber-900"}`}>
                {isDomainComplete
                  ? `הושלמו ${completedDomains} מתוך ${visibleDomains.length} תחומים שנבחרו.`
                  : `נענו ${answeredQuestions} מתוך ${totalQuestions} שאלות.`}
                 {!isFullyAnswered
                   ? ` אפשר לחזור לתחומים שבהם חסר ${isDomainComplete ? "מענה או הערה" : "מענה"} ולהשלים אותם, או לשמור ולהמשיך בהמשך.`
                  : " אפשר לחזור ולערוך כל תחום לפני שמירת הפרופיל."}
              </p>
              {saved && (
                <p className="text-xs font-medium text-emerald-800">ההתקדמות נשמרה.</p>
              )}
              <ul className="mt-3 grid gap-2 sm:grid-cols-2" aria-label="סיכום והשלמת תחומי הפרופיל">
                {visibleDomains.map((item, index) => {
          const domainAnswered = item.questions.filter(isQuestionAnswered).length;
          const isComplete = domainComplete(item, index);
                  return (
                    <li key={item.id}>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={`min-h-12 w-full justify-between gap-3 bg-white px-3 text-right ${
                        isComplete ? "border-emerald-200" : "border-amber-200"
                      }`}
                      onClick={() => {
                        hasInteracted.current = true;
                        cancelQueuedAutoSave();
                        autoSaveVersion.current += 1;
                        focusDomainHeading.current = true;
                        setFinished(false);
                        setActiveIndex(index);
                        setReturnToReview(true);
                        setSaved(false);
                        setSaveFailed(false);
                        setAnnouncement(describeDomain(index));
                      }}
                      data-testid={`guided-questionnaire-review-domain-${item.id}`}
                      aria-label={`${displayDomainLabel(item.label || item.id)}: ${domainAnswered} מתוך ${item.questions.length} שאלות נענו. ${isComplete ? "התחום הושלם" : isDomainComplete ? "חסר מענה או הערה" : "אפשר להשלים את התחום"}`}
                    >
                      <span className="min-w-0 truncate font-medium">
                        {displayDomainLabel(item.label || item.id)}
                      </span>
                      <span className={`shrink-0 text-xs font-semibold ${isComplete ? "text-emerald-700" : "text-amber-700"}`}>
                        {isComplete ? "הושלם" : `${domainAnswered}/${item.questions.length} נענו`}
                      </span>
                    </Button>
                    </li>
                  );
                })}
              </ul>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 gap-2 border-emerald-200 bg-white"
                onClick={() => {
                  hasInteracted.current = true;
                  focusDomainHeading.current = true;
                  setFinished(false);
                  setActiveIndex(0);
                  setReturnToReview(true);
                  setSaved(false);
                  setSaveFailed(false);
                  setAnnouncement(describeDomain(0));
                }}
              >
                <ArrowRight className="h-4 w-4" />
                חזרה לתשובות
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div
            className="min-w-0 space-y-4 rounded-2xl border border-slate-100 bg-slate-50/70 p-3 md:p-5"
            role="group"
            aria-labelledby={`${idPrefix}-domain-heading`}
            data-testid={`guided-questionnaire-domain-${domain.id}`}
          >
            <div className="space-y-1">
              <h4
                ref={domainHeadingRef}
                id={`${idPrefix}-domain-heading`}
                tabIndex={-1}
                className="break-words font-bold text-primary text-base md:text-lg [overflow-wrap:anywhere]"
              >
                {displayDomainLabel(domain.label || domain.id)}
              </h4>
              <p className="text-xs text-slate-500">
                {currentAnswered} מתוך {domain.questions.length} שאלות נענו בתחום הזה
              </p>
            </div>

            <div className="space-y-3">
              {domain.questions.map((question, questionIndex) => (
                <fieldset
                  key={question.id}
                  className="min-w-0 space-y-3 rounded-xl border border-slate-100 bg-white p-3 md:p-4"
                >
                  <legend className="block w-full max-w-full whitespace-normal break-words px-1 [overflow-wrap:anywhere]">
                    <span className="flex min-w-0 items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary"
                      >
                        {questionIndex + 1}
                      </span>
                      <span className="min-w-0 break-words pt-0.5 text-xs font-bold leading-5 text-slate-800 md:text-sm [overflow-wrap:anywhere]">
                        {displayClinicalText(question.text)}
                      </span>
                    </span>
                    {activeDomainResolution?.resolved.questions.find(
                      (entry) => entry.question.id === question.id,
                    )?.displayTag && (
                      <span className="mr-8 mt-1 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {activeDomainResolution.resolved.questions.find(
                          (entry) => entry.question.id === question.id,
                        )?.displayTag}
                      </span>
                    )}
                  </legend>
                  <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                    {question.options.map((option, optionIndex) => {
                      const inputId = `${idPrefix}-${question.id}-${optionIndex}`;
                      return (
                        <div
                          key={option}
                          className="min-w-0"
                        >
                          <Label
                            htmlFor={inputId}
                            className={`flex min-h-12 w-full min-w-0 cursor-pointer items-start gap-3 rounded-xl border px-3 py-3 text-right transition-colors ${
                              isOptionSelected(question, option)
                                ? "border-primary/30 bg-primary/[0.06] text-slate-900"
                                : "border-slate-200 bg-white text-slate-700 hover:border-primary/30 hover:bg-slate-50"
                            }`}
                          >
                            <Checkbox
                              id={inputId}
                              checked={isOptionSelected(question, option)}
                              onCheckedChange={() => {
                                clearSaved();
                                onToggleOption(question, option);
                              }}
                              disabled={inputsDisabled || isSaving}
                              className="mt-0.5 h-5 w-5 shrink-0"
                              data-testid={`guided-question-option-${question.id}-${optionIndex}`}
                            />
                            <span className="min-w-0 break-words text-base font-normal leading-6 md:text-sm [overflow-wrap:anywhere]">
                              {displayClinicalText(option)}
                            </span>
                          </Label>
                        </div>
                      );
                    })}
                  </div>
              {getQuestionNote && onQuestionNoteChange && (() => {
                    const note = getQuestionNote(domain, question);
                    const isNoteExpanded =
                      expandedQuestionNotes[question.id] ?? Boolean(note.trim());
                    const noteId = `${idPrefix}-${question.id}-note`;
                    return (
                      <div className="space-y-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="min-h-11 px-2 text-xs text-primary"
                          aria-expanded={isNoteExpanded}
                          aria-controls={noteId}
                          onClick={() =>
                            setExpandedQuestionNotes((current) => ({
                              ...current,
                              [question.id]: !isNoteExpanded,
                            }))
                          }
                          data-testid={`guided-question-note-toggle-${question.id}`}
                        >
                          {isNoteExpanded
                            ? "הסתרת הערה"
                            : note.trim()
                              ? "עריכת הערה קיימת"
                              : "הוספת הערה או דוגמה (לא חובה)"}
                        </Button>
                        {isNoteExpanded && (
                          <div className="space-y-1.5">
                            <Label
                              htmlFor={noteId}
                              className="text-xs font-medium text-slate-600"
                            >
                              הרחבה קלינית לשאלה {questionIndex + 1} (לא חובה)
                            </Label>
                            <Textarea
                              id={noteId}
                              value={note}
                              onChange={(event) => {
                                clearSaved();
                                onQuestionNoteChange(domain, question, event.target.value);
                              }}
                              disabled={inputsDisabled || isSaving}
                              className="min-h-20 w-full min-w-0 rounded-xl border-slate-200 bg-white text-base md:text-sm"
                               placeholder="תארו דוגמה, רמת תיווך או השפעה על התפקוד בשגרה..."
                              data-testid={`guided-question-note-${question.id}`}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </fieldset>
              ))}
            </div>

            {hiddenDiagnosisQuestionsCount > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10"
                onClick={() => {
                  hasInteracted.current = true;
                  setShowAllDiagnosisQuestionsByDomain((current) => ({
                    ...current,
                    [domain.id]: true,
                  }));
                }}
                data-testid={`guided-questionnaire-show-more-diagnosis-${domain.id}`}
              >
                הצג שאלות מיקוד נוספות ({hiddenDiagnosisQuestionsCount})
              </Button>
            )}

            {renderDomainNotice?.(domain, activeIndex)}

            {(() => {
              const domainNote = getNote(domain, activeIndex);
              const noteId = `${idPrefix}-${domain.id}-notes`;
              const headings = [
                "רמת תיווך ועצמאות:",
                "ביטוי בתפקוד היומיומי:",
                "גורמים מסייעים / מעכבים:",
              ];
              return (
                <section className="space-y-2 rounded-xl border border-primary/15 bg-white p-3 md:p-4" aria-labelledby={`${noteId}-heading`}>
                  <div className="space-y-1">
                    <h5 id={`${noteId}-heading`} className="text-sm font-bold text-slate-800">
                      הרחבה והערות קליניות לתחום
                    </h5>
                    <p className="text-xs leading-5 text-slate-600">
                      אפשר לפרט תפקוד בשגרה, עצמאות, הצלחות, תמיכות והקשר. גם הערות קצרות לשאלות נשמרות.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {headings.map((heading, headingIndex) => (
                      <Button
                        key={heading}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-10 text-xs"
                        disabled={inputsDisabled || isSaving}
                        onClick={() => {
                          clearSaved();
                          onNoteChange(
                            domain,
                            activeIndex,
                            appendClinicalNoteHeading(domainNote, heading),
                          );
                        }}
                        data-testid={`guided-domain-note-heading-${domain.id}-${headingIndex}`}
                      >
                        {heading}
                      </Button>
                    ))}
                  </div>
                  <Label htmlFor={noteId} className="text-xs font-semibold text-slate-600">
                    הרחבה מסכמת לתחום (לא חובה)
                  </Label>
                  <Textarea
                    id={noteId}
                    value={domainNote}
                    onChange={(event) => {
                      clearSaved();
                      onNoteChange(domain, activeIndex, event.target.value);
                    }}
                    disabled={inputsDisabled || isSaving}
                    className="min-h-28 w-full min-w-0 rounded-xl border-slate-200 bg-white text-base md:text-sm"
                    placeholder="אפשר להוסיף מידע כללי על התחום, מעבר להערות שצורפו לשאלות."
                    data-testid={`guided-domain-note-${domain.id}`}
                  />
                </section>
              );
            })()}
          </div>

          <div className="sticky bottom-0 z-10 -mx-3 flex flex-col-reverse gap-2 border-t bg-white/95 px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur sm:static sm:mx-0 sm:flex-row sm:items-center sm:justify-between sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 sm:backdrop-blur-0">
            <span className={`min-h-6 text-center text-xs font-medium ${
              autoSaveState === "error" ? "text-red-700" : "text-emerald-700"
            }`} data-testid="guided-questionnaire-autosave-status">
              {autoSaveState === "saving"
                ? "שומר/ת..."
                : autoSaveState === "saved"
                  ? "נשמר אוטומטית"
                  : autoSaveState === "error"
                    ? "השמירה נכשלה — אפשר לנסות שוב"
                    : ""}
            </span>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                onClick={() => void moveTo(activeIndex - 1)}
                disabled={activeIndex === 0 || isSaving || navigationDisabled}
                className="min-h-12 w-full justify-center gap-2 sm:w-auto"
                data-testid="guided-questionnaire-previous"
              >
                <ArrowRight className="h-4 w-4" />
                הקודם
              </Button>
              {returnToReview && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void saveAndReturnToReview()}
                disabled={isSaving || navigationDisabled}
                className="min-h-12 w-full justify-center gap-2 sm:w-auto"
                data-testid="guided-questionnaire-return-to-review"
              >
                {isSaving ? "שומר/ת..." : "חזרה לסיכום התחומים"}
              </Button>
              )}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                type="button"
                variant="ghost"
                onClick={() => void moveTo(activeIndex + 1)}
                disabled={isSaving || navigationDisabled}
                className="min-h-12 w-full justify-center gap-2 text-slate-600 sm:w-auto"
                data-testid="guided-questionnaire-skip"
              >
                <SkipForward className="h-4 w-4" />
                {activeIndex === visibleDomains.length - 1 ? "דלג/י וסיום" : "דלג/י על התחום"}
              </Button>
              <Button
                type="button"
                onClick={() => void moveTo(activeIndex + 1)}
                disabled={isSaving || navigationDisabled}
                className="min-h-12 w-full justify-center gap-2 sm:w-auto"
                data-testid="guided-questionnaire-next"
              >
                {isSaving ? "שומר/ת..." : activeIndex === visibleDomains.length - 1 ? "סיום השאלון" : "המשך"}
                {!isSaving && <ArrowLeft className="h-4 w-4" />}
              </Button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
