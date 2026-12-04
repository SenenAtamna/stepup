import React from "react";
import {
  Activity,
  ChevronDown,
  ClipboardList,
  LayoutGrid,
  Users,
} from "lucide-react";

export type PrivateDashboardSection =
  | "attention"
  | "patients"
  | "tools"
  | "activity";

type Props = {
  activeSection: PrivateDashboardSection | null;
  attentionCount: number | null;
  patientCount: number;
  activityCount: number;
  onSelect: (section: PrivateDashboardSection) => void;
};

const sections = [
  { id: "attention", title: "דורש טיפול", icon: ClipboardList },
  { id: "patients", title: "רשימת מטופלים", icon: Users },
  { id: "tools", title: "פעולות מהירות", icon: LayoutGrid },
  { id: "activity", title: "פעילות אחרונה", icon: Activity },
] as const satisfies ReadonlyArray<{
  id: PrivateDashboardSection;
  title: string;
  icon: typeof ClipboardList;
}>;

export default function PrivateDashboardSectionCards({
  activeSection,
  attentionCount,
  patientCount,
  activityCount,
  onSelect,
}: Props) {
  const badgeFor = (section: PrivateDashboardSection) => {
    if (section === "attention") return attentionCount === null ? "…" : String(attentionCount);
    if (section === "patients") return String(patientCount);
    if (section === "activity") return String(activityCount);
    return null;
  };

  return (
    <div
      className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4"
      role="group"
      aria-label="אזורי לוח העבודה הפרטי"
      data-testid="private-dashboard-section-cards"
    >
      {sections.map(({ id, title, icon: Icon }) => {
        const expanded = activeSection === id;
        const badge = badgeFor(id);
        return (
          <button
            key={id}
            type="button"
            aria-expanded={expanded}
            aria-controls={expanded ? "private-dashboard-active-panel" : undefined}
            aria-label={badge === null ? title : `${title}, ${badge}`}
            data-testid={`private-dashboard-card-${id}`}
            onClick={() => onSelect(id)}
            className={`flex min-h-[58px] min-w-0 items-center justify-between gap-1.5 rounded-xl border bg-white px-2 py-1.5 text-right shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176b68] focus-visible:ring-offset-2 sm:min-h-[68px] sm:px-3 ${
              expanded
                ? "border-[#176b68] ring-2 ring-[#176b68]/20"
                : "border-[#14324a]/10 hover:border-[#5fb4a8]"
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                expanded ? "bg-[#176b68] text-white" : "bg-[#eef7f6] text-[#176b68]"
              }`}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="truncate text-[11px] font-bold text-[#14324a] sm:text-sm">{title}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {badge !== null ? (
                <span
                  className="min-w-6 rounded-full bg-[#14324a]/5 px-1.5 py-0.5 text-center text-[11px] font-bold tabular-nums text-[#14324a]"
                  data-testid={`private-dashboard-count-${id}`}
                >
                  {badge}
                </span>
              ) : null}
              <ChevronDown
                className={`h-4 w-4 text-slate-400 transition-transform ${expanded ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </span>
          </button>
        );
      })}
    </div>
  );
}
