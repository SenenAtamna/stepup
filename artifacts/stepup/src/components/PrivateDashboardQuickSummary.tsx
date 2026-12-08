import React from "react";
import { CalendarDays, ClipboardCheck, FileText } from "lucide-react";

type Props = {
  treatmentsToday: number;
  openDocumentation: number;
  plansDue: number;
  loading: boolean;
  onTreatmentsClick: () => void;
  onDocumentationClick: () => void;
  onPlansClick: () => void;
};

const numberLabel = (value: number, loading: boolean) =>
  loading ? "…" : String(value);

export default function PrivateDashboardQuickSummary({
  treatmentsToday,
  openDocumentation,
  plansDue,
  loading,
  onTreatmentsClick,
  onDocumentationClick,
  onPlansClick,
}: Props) {
  const todayLabel = new Intl.DateTimeFormat("he-IL", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  const metrics = [
    {
      label: "טיפולים היום",
      value: numberLabel(treatmentsToday, loading),
      icon: CalendarDays,
      onClick: onTreatmentsClick,
      testId: "summary-treatments-today",
    },
    {
      label: "תיעודים פתוחים",
      value: numberLabel(openDocumentation, loading),
      icon: ClipboardCheck,
      onClick: onDocumentationClick,
      testId: "summary-open-documentation",
    },
    {
      label: 'תל״א לעדכון',
      value: numberLabel(plansDue, loading),
      icon: FileText,
      onClick: onPlansClick,
      testId: "summary-plans-due",
    },
  ] as const;

  const summaryLine = loading
    ? "טוען את תמונת המצב להיום"
    : treatmentsToday === 0 && openDocumentation === 0 && plansDue === 0
      ? "הכול מעודכן להיום"
      : [
          treatmentsToday > 0 ? `${treatmentsToday} טיפולים היום` : null,
          openDocumentation > 0 ? `${openDocumentation} תיעודים ממתינים` : null,
          plansDue > 0 ? `${plansDue} תוכניות לעדכון` : null,
        ].filter(Boolean).join(" · ");

  return (
    <section
      className="rounded-xl border border-[#14324a]/10 bg-white px-3 py-2 shadow-sm"
      aria-label="סיכום מהיר"
      data-testid="private-dashboard-quick-summary"
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[#14324a]">סיכום מהיר</h2>
        <span className="whitespace-nowrap text-[10px] font-bold text-slate-600 sm:text-xs" data-testid="summary-today-date">
          {todayLabel}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {metrics.map(({ label, value, icon: Icon, onClick, testId }) => (
          <button
            key={testId}
            type="button"
            onClick={onClick}
            className="flex min-w-0 items-center justify-center gap-1 rounded-lg bg-slate-50 px-1.5 py-1 text-center transition-colors hover:bg-[#eef7f6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176b68]"
            data-testid={testId}
          >
            <Icon className="h-3.5 w-3.5 shrink-0 text-[#176b68]" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-base font-bold leading-4 tabular-nums text-[#14324a]">{value}</span>
              <span className="block text-[10px] font-bold leading-3 text-slate-700 sm:text-xs">{label}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="mt-1 text-[10px] font-bold leading-4 text-slate-700 sm:text-xs" data-testid="summary-status-line">
        {summaryLine}
      </p>
    </section>
  );
}
