import React from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type ClinicalProfileSummaryField = "background" | "strengths" | "adaptations";

type Props = {
  idPrefix: string;
  values: Record<ClinicalProfileSummaryField, string>;
  onChange: (field: ClinicalProfileSummaryField, value: string) => void;
  disabled?: boolean;
  title?: string;
};

const fields: Array<{
  key: ClinicalProfileSummaryField;
  label: string;
  className?: string;
  placeholder?: string;
}> = [
  {
    key: "background",
    label: "רקע כללי והקשר תפקודי",
    className: "sm:col-span-2",
    placeholder: "מידע מסכם שחשוב להביא בחשבון בתכנון המטרות...",
  },
  {
    key: "strengths",
    label: "חוזקות, תחומי עניין ומה שעובד היטב",
    placeholder: "מה מסייע לילד/ה להשתתף ולהצליח?",
  },
  {
    key: "adaptations",
    label: "התאמות סביבתיות ותמיכות",
    placeholder: "אילו התאמות או תמיכות עוזרות בשגרה?",
  },
];

export default function ClinicalProfileSummaryFields({
  idPrefix,
  values,
  onChange,
  disabled = false,
  title,
}: Props) {
  return (
    <section className="space-y-3" data-testid={`${idPrefix}-summary-fields`}>
      {title && <h4 className="font-bold text-slate-900">{title}</h4>}
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(({ key, label, className = "", placeholder }) => {
          const id = `${idPrefix}-${key}`;
          return (
            <div key={key} className={`min-w-0 space-y-2 ${className}`}>
              <Label htmlFor={id}>{label}</Label>
              <Textarea
                id={id}
                value={values[key]}
                onChange={(event) => onChange(key, event.target.value)}
                disabled={disabled}
                className="min-h-24 w-full text-base md:text-sm"
                placeholder={placeholder}
                data-testid={`${idPrefix}-${key}`}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
