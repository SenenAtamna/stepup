import React from "react";

const DISCLAIMER_TEXT =
  "תבנית עבודה קלינית מבית StepUp — מבוססת על עקרונות SMART ומודל אקולוגי לגיל הרך. מיועדת להתאמה אישית באחריות איש המקצוע המטפל.";

export function ClinicalWorkDisclaimer({ className = "" }: { className?: string }) {
  return (
    <aside
      role="note"
      aria-label="הבהרה מקצועית"
      data-testid="clinical-work-disclaimer"
      className={`rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px] leading-relaxed text-slate-500 print:bg-white print:text-slate-600 ${className}`}
    >
      {DISCLAIMER_TEXT}
    </aside>
  );
}
