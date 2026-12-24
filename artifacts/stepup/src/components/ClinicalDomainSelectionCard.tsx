import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import type { DomainSection } from "@/utils/profession-form-config";
import { displayClinicalText } from "@/utils/goal-bank";

type Props = {
  domain: DomainSection;
  checked: boolean;
  onToggle: () => void;
  suggested?: boolean;
  disabled?: boolean;
  testId: string;
};

export default function ClinicalDomainSelectionCard({
  domain,
  checked,
  onToggle,
  suggested = false,
  disabled = false,
  testId,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = `${testId}-subtopics`;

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
              משיק לאבחנה שצוינה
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
          {domain.questions.length ? (
            <ul className="list-inside list-disc space-y-1">
              {domain.questions.map((question) => (
                <li key={question.id} className="break-words">
                  {displayClinicalText(question.text)}
                </li>
              ))}
            </ul>
          ) : (
            <p>אין שאלות נוספות בתחום הזה.</p>
          )}
        </div>
      )}
    </div>
  );
}
