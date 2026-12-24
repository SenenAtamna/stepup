import React, { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  COMMON_DIAGNOSIS_TAGS,
  DIAGNOSIS_STATUS_LABELS,
  parseStructuredDiagnosis,
  serializeStructuredDiagnosis,
  type DiagnosisStatus,
} from "@/utils/diagnosis";

type DiagnosisEditorProps = {
  value: string;
  status?: DiagnosisStatus;
  onChange: (value: string, status: DiagnosisStatus) => void;
  disabled?: boolean;
  idPrefix: string;
  persistStatusInValue?: boolean;
};

const STATUS_OPTIONS: DiagnosisStatus[] = ["confirmed", "in_evaluation", "none"];

function diagnosisDetailsForTags(value: string) {
  return value
    .split(/[,;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export default function DiagnosisEditor({
  value,
  status: statusProp,
  onChange,
  disabled = false,
  idPrefix,
  persistStatusInValue = false,
}: DiagnosisEditorProps) {
  const parsed = parseStructuredDiagnosis(value, statusProp);
  const [details, setDetails] = useState(parsed.details);

  useEffect(() => {
    setDetails(parseStructuredDiagnosis(value, statusProp).details);
  }, [value, statusProp]);

  const update = (nextStatus: DiagnosisStatus, nextDetails: string) => {
    onChange(
      persistStatusInValue
        ? serializeStructuredDiagnosis(nextStatus, nextDetails)
        : nextStatus === "none" ? "" : nextDetails,
      nextStatus,
    );
  };

  const detailParts = diagnosisDetailsForTags(details);
  const toggleTag = (tag: string) => {
    const existing = detailParts.some((part) => part.toLocaleLowerCase() === tag.toLocaleLowerCase());
    const nextParts = existing
      ? detailParts.filter((part) => part.toLocaleLowerCase() !== tag.toLocaleLowerCase())
      : [...detailParts, tag];
    const nextDetails = nextParts.join(", ");
    setDetails(nextDetails);
    update(parsed.status, nextDetails);
  };

  return (
    <section className="space-y-3" data-testid={`${idPrefix}-diagnosis-editor`}>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-slate-800">מה ידוע על האבחנה?</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {STATUS_OPTIONS.map((status) => (
            <button
              key={status}
              type="button"
              disabled={disabled}
              aria-pressed={parsed.status === status}
              onClick={() => update(status, status === "none" ? "" : details)}
              className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:opacity-60 ${
                parsed.status === status
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-slate-200 bg-white text-slate-600 hover:border-primary/40"
              }`}
              data-testid={`${idPrefix}-diagnosis-status-${status}`}
            >
              {DIAGNOSIS_STATUS_LABELS[status]}
            </button>
          ))}
        </div>
      </fieldset>

      {parsed.status !== "none" ? (
        <>
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-diagnosis-tags`} className="text-sm font-semibold text-slate-800">
              סימונים מהירים, אם רלוונטי
            </Label>
            <div id={`${idPrefix}-diagnosis-tags`} className="flex flex-wrap gap-2">
              {COMMON_DIAGNOSIS_TAGS.map((tag) => {
                const selected = detailParts.some((part) => part.toLocaleLowerCase() === tag.toLocaleLowerCase());
                return (
                  <button
                    key={tag}
                    type="button"
                    disabled={disabled}
                    aria-pressed={selected}
                    onClick={() => toggleTag(tag)}
                    className={`min-h-10 rounded-full border px-3 text-xs font-medium transition-colors disabled:opacity-60 ${
                      selected ? "border-primary bg-primary text-white" : "border-slate-200 bg-white text-slate-700"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-diagnosis-details`} className="text-sm">
              פרטים נוספים
            </Label>
            <Input
              id={`${idPrefix}-diagnosis-details`}
              value={details}
              onChange={(event) => {
                setDetails(event.target.value);
                update(parsed.status, event.target.value);
              }}
              disabled={disabled}
              placeholder={parsed.status === "confirmed" ? "אפשר לפרט אבחנה שאושרה" : "אפשר לציין מה נמצא בבירור"}
              className="min-h-11"
              data-testid={`${idPrefix}-diagnosis-details`}
            />
          </div>
          {parsed.isLegacy && (
            <p className="text-xs leading-5 text-slate-500" role="note">
              נשמר בעבר תיאור חופשי. הוא נשאר ללא שינוי עד שתעדכנו את השדה.
            </p>
          )}
        </>
      ) : (
        <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600">
          אפשר להוסיף סיבת הפניה והקשר בשדות הרקע. לא יוצגו מטרות על סמך אבחנה שלא נמסרה.
        </p>
      )}
    </section>
  );
}
