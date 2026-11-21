import React from "react";

const DISCLAIMER_TEXT =
  "התוכן המופק באמצעות כלי ה-AI של STEPUP נועד לשמש ככלי עזר מקצועי בלבד ואינו מחליף שיקול דעת פדגוגי או טיפולי של איש המקצוע. האחריות לבדיקת התוכן ואישורו הסופי חלה על המשתמש. הנתונים מעובדים לצורך הפקת המסמך בלבד ואינם משמשים לאימון מודלי בינה מלאכותית ציבוריים.";

export function ClinicalWorkDisclaimer({ className = "" }: { className?: string }) {
  return (
    <aside
      role="note"
      aria-label="שקיפות AI ואחריות מקצועית"
      data-testid="ai-transparency-disclaimer"
      dir="rtl"
      className={`rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs leading-6 text-slate-600 print:bg-white print:text-slate-600 ${className}`}
    >
      {DISCLAIMER_TEXT}
    </aside>
  );
}
