import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import type { DomainSection, VisibleQuestionEntry } from "@/utils/profession-form-config";
import { displayClinicalText } from "@/utils/goal-bank";

type Props = {
  domain: DomainSection;
  checked: boolean;
  onToggle: () => void;
  suggested?: boolean;
  previewQuestions?: readonly VisibleQuestionEntry[];
  hiddenDiagnosisQuestionsCount?: number;
  disabled?: boolean;
  testId: string;
};

export default function ClinicalDomainSelectionCard({
  domain,
  checked,
  onToggle,
  suggested = false,
  previewQuestions,
  hiddenDiagnosisQuestionsCount = 0,
  disabled = false,
  testId,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = `${testId}-subtopics`;
  const previewEntries: readonly VisibleQuestionEntry[] = previewQuestions ??
    domain.questions.map((question) => ({ question, layer: "core" as const }));

  return (
    <div
      className={`min-w-0 rounded-xl border p-3 ${
        checked ? "border-primary bg-primary/5" : "border-slate-200 bg-white"
      }`}
      data-testid={`${testId}-card`}
    >
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3">
          <Checkbox
            checked={checked}
            onCheckedChange={onToggle}
            disabled={disabled}
            data-testid={testId}
          />
          <span className="min-w-0 break-words font-medium">
            {displayClinicalText(domain.label || domain.id)}
          </span>
          {suggested && (
            <span className="shrink-0 rounded-full bg-sky-100 px-2 py-1 text-[11px] font-medium text-sky-900">
              מומלץ לבדיקה לפי האבחנה
            </span>
          )}
        </label>
        <button
          type="button"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1 self-start rounded-lg px-2 text-xs font-semibold text-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:self-auto"
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => setExpanded((value) => !value)}
          data-testid={`${testId}-preview-toggle`}
        >
          {expanded ? "הסתרת תתי־נושאים" : "מה כולל התחום?"}
          {expanded
            ? <ChevronUp className="h-4 w-4" aria-hidden="true" />
            : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
      {expanded && (
        <div
          id={detailsId}
          className="mt-2 rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-700"
          data-testid={`${testId}-subtopics`}
        >
          <p className="mb-1 font-semibold text-slate-800">תתי־הנושאים בשאלון</p>
          {previewEntries.length ? (
            <ul className="list-inside list-disc space-y-1">
              {previewEntries.map(({ question, displayTag }) => (
                <li key={question.id} className="break-words">
                  {displayClinicalText(question.text)}
                  {displayTag && (
                    <span className="mr-2 inline-flex rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      {displayTag}
                    </span>
                  )}
                </li>
              ))}
              {hiddenDiagnosisQuestionsCount > 0 && (
                <li className="list-none text-xs font-medium text-slate-500">
                  {hiddenDiagnosisQuestionsCount} שאלות מיקוד נוספות זמינות בשלב המילוי
                </li>
              )}
            </ul>
          ) : (
            <p>אין שאלות נוספות בתחום הזה.</p>
          )}
        </div>
      )}
    </div>
  );
}
