import React, { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  COMMON_DIAGNOSIS_TAGS,
  DIAGNOSIS_STATUS_LABELS,
  FUNCTIONAL_DIAGNOSIS_FOCUSES,
  hasUnmappedCustomDiagnosis,
  parseFunctionalDiagnosisFocuses,
  parseStructuredDiagnosis,
  serializeDiagnosisWithFunctionalFocuses,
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
  return parseFunctionalDiagnosisFocuses(value).diagnosis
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
  const { diagnosis: diagnosisWithoutFocus, focuses: selectedFocuses } =
    parseFunctionalDiagnosisFocuses(details);
  const showFunctionalFocuses = hasUnmappedCustomDiagnosis(details, parsed.status);
  const toggleTag = (tag: string) => {
    const existing = detailParts.some((part) => part.toLocaleLowerCase() === tag.toLocaleLowerCase());
    const nextParts = existing
      ? detailParts.filter((part) => part.toLocaleLowerCase() !== tag.toLocaleLowerCase())
      : [...detailParts, tag];
    const nextDetails = serializeDiagnosisWithFunctionalFocuses(
      nextParts.join(", "),
      selectedFocuses,
    );
    setDetails(nextDetails);
    update(parsed.status, nextDetails);
  };
  const toggleFunctionalFocus = (focus: (typeof FUNCTIONAL_DIAGNOSIS_FOCUSES)[number]["label"]) => {
    const nextFocuses = selectedFocuses.includes(focus)
      ? selectedFocuses.filter((item) => item !== focus)
      : [...selectedFocuses, focus];
    const nextDetails = serializeDiagnosisWithFunctionalFocuses(
      diagnosisWithoutFocus,
      nextFocuses,
    );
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
              פרטים נוספים או אבחנה חופשית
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
          {showFunctionalFocuses && (
            <div className="space-y-2 rounded-xl bg-slate-50 p-3">
              <p className="text-xs font-medium leading-5 text-slate-700">
                מוקדי השפעה תפקודיים למיקוד השאלון (אופציונלי):
              </p>
              <div className="flex flex-wrap gap-2">
                {FUNCTIONAL_DIAGNOSIS_FOCUSES.map(({ label }) => {
                  const selected = selectedFocuses.includes(label);
                  return (
                    <button
                      key={label}
                      type="button"
                      disabled={disabled}
                      aria-pressed={selected}
                      onClick={() => toggleFunctionalFocus(label)}
                      className={`min-h-9 rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
                        selected
                          ? "border-primary bg-primary text-white"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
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
