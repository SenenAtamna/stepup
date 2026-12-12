import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpLeft,
  Building2,
  ClipboardList,
  FolderOpen,
  Search,
  Settings2,
  UsersRound,
  X,
} from "lucide-react";
import { organizationChildPath, organizationWorkspacePath } from "@/lib/organization-paths";
import { BrandMark, StepUpWordmark } from "@/components/BrandMark";

export type ManagerDashboardChild = {
  id: string;
  name: string;
  age?: number;
  class_id?: string | null;
  class_name?: string;
  status?: string;
  updated_at?: string;
};

export type ManagerDashboardClass = {
  id: string;
  name: string;
  normalizedName?: string;
  isActive?: boolean;
  childCount?: number;
};

export type ManagerSummary = { therapist_count: number; child_count: number };

type Props = {
  organization: { id: string; name: string; type?: string | null; organization_role?: string | null };
  isSystemAdmin: boolean;
  childrenList: ManagerDashboardChild[];
  managedClasses?: ManagerDashboardClass[];
  summary: ManagerSummary | null;
  onBack: () => void;
};

const dateFormatter = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "short" });

function formatUpdated(value?: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : dateFormatter.format(date);
}

export function workspaceSectionPath(organizationId: string, section: "" | "children" | "team" | "reports" | "organization") {
  return `${organizationWorkspacePath(organizationId)}${section}`;
}

export default function ManagerOrganizationDashboard({ organization, isSystemAdmin, childrenList, managedClasses = [], summary, onBack }: Props) {
  const [query, setQuery] = useState("");
  const [classFilter, setClassFilter] = useState<string | null>(null);

  const classes = useMemo(() => {
    if (managedClasses.length) {
      return managedClasses.map((item) => ({
        id: item.id,
        name: item.name,
        normalizedName: item.normalizedName || item.name.trim().replace(/\s+/gu, " ").toLocaleLowerCase("he"),
        count: item.childCount ?? childrenList.filter((child) =>
          child.class_id === item.id
          || child.class_name?.trim().replace(/\s+/gu, " ").toLocaleLowerCase("he")
            === (item.normalizedName || item.name.trim().replace(/\s+/gu, " ").toLocaleLowerCase("he")),
        ).length,
        isActive: item.isActive !== false,
      })).sort((a, b) => a.name.localeCompare(b.name, "he"));
    }
    const counts = new Map<string, number>();
    for (const child of childrenList) {
      if (child.class_name) counts.set(child.class_name, (counts.get(child.class_name) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], "he")).map(([name, count]) => ({
      id: name,
      name,
      normalizedName: name.trim().replace(/\s+/gu, " ").toLocaleLowerCase("he"),
      count,
      isActive: true,
    }));
  }, [childrenList, managedClasses]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return childrenList.filter((child) => {
      if (classFilter) {
        const selectedClass = classes.find((item) => item.id === classFilter);
        const childClassName = (child.class_name || "").trim().replace(/\s+/gu, " ").toLocaleLowerCase("he");
        if (child.class_id !== classFilter && childClassName !== selectedClass?.normalizedName) return false;
      }
      if (!term) return true;
      return [child.name, child.class_name, child.status].some((v) => v?.toLowerCase().includes(term));
    });
  }, [childrenList, query, classFilter, classes]);

  const roleLabel = organization.organization_role === "manager" ? "מנהל/ת ארגון" : isSystemAdmin ? "גישת מנהל מערכת" : "מנהל/ת ארגון";
  const tools = [
    { key: "children", section: "children" as const, title: "ניהול ילדים", text: "הוספה, עריכה ושיוך אנשי מקצוע", icon: FolderOpen },
    { key: "team", section: "team" as const, title: "צוות ובקשות הצטרפות", text: "אישור מטפלים וניהול חברות", icon: UsersRound },
    { key: "reports", section: "reports" as const, title: "דוחות ותוכניות משותפות", text: "סיכומים ותל״א לפי ילד", icon: ClipboardList },
    { key: "organization", section: "organization" as const, title: "הגדרות הארגון", text: "פרטים, קוד חיבור וסביבה", icon: Settings2 },
  ];

  return (
    <div className="space-y-5" data-testid="manager-organization-dashboard">
      <section className="relative overflow-hidden rounded-3xl bg-[#14324a] text-[#f4efe6] shadow-[0_18px_40px_-24px_rgba(20,50,74,0.7)]">
        <div aria-hidden className="pointer-events-none absolute -left-16 -top-24 h-64 w-64 rounded-full bg-[#f2a65a]/20" />
        <div aria-hidden className="pointer-events-none absolute -bottom-28 left-1/3 h-56 w-56 rounded-full bg-[#5fb4a8]/15" />
        <div className="relative flex flex-col gap-5 p-5 sm:p-7 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#f4efe6] p-2.5 shadow-inner">
              <BrandMark className="h-full w-full" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="rounded-full bg-[#f2a65a] px-2.5 py-1 text-[#14324a]" data-testid="text-manager-role">{roleLabel}</span>
                {organization.type ? <span className="rounded-full border border-white/20 px-2.5 py-1 text-white/80">{organization.type}</span> : null}
              </div>
              <p className="mt-3 flex items-baseline gap-1 text-sm text-white/70">
                לוח בקרה ארגוני · <StepUpWordmark tone="dark" className="text-sm" />
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={workspaceSectionPath(organization.id, "")}
              className="inline-flex items-center gap-2 rounded-xl bg-[#f2a65a] px-4 py-2.5 text-sm font-bold text-[#14324a] transition-transform hover:bg-[#f5b678] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a65a] focus-visible:ring-offset-2 focus-visible:ring-offset-[#14324a] motion-safe:hover:-translate-y-0.5"
              data-testid="link-manager-workspace"
            >
              <Building2 className="h-4 w-4" />
              כניסה למרחב הניהול המלא
            </a>
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 rounded-xl border border-white/25 px-4 py-2.5 text-sm font-semibold text-white/90 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              data-testid="button-back-to-organizations"
            >
              <ArrowLeft className="h-4 w-4" />
              חזרה לארגונים
            </button>
          </div>
        </div>
        <dl className="relative grid grid-cols-2 border-t border-white/10 sm:grid-cols-3">
          <Stat label="ילדים בארגון" value={String(childrenList.length)} testId="stat-children" />
          <Stat label="אנשי מקצוע מאושרים" value={summary ? String(summary.therapist_count) : "לא זמין"} testId="stat-therapists" />
          <Stat label="כיתות / קבוצות" value={String(classes.length)} testId="stat-classes" className="col-span-2 sm:col-span-1" />
        </dl>
      </section>

      <section aria-labelledby="manager-tools-title">
        <h2 id="manager-tools-title" className="mb-2.5 text-sm font-bold text-[#14324a]/70">כלי ניהול</h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {tools.map(({ key, section, title, text, icon: Icon }) => (
            <a
              key={key}
              href={workspaceSectionPath(organization.id, section)}
              className="group flex items-center gap-3 rounded-2xl border border-[#14324a]/10 bg-[#fbf8f2] p-3.5 transition-[transform,border-color] hover:border-[#f2a65a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a65a] motion-safe:hover:-translate-y-0.5"
              data-testid={`link-manager-tool-${key}`}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#14324a] text-[#f2a65a]">
                <Icon className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-[#14324a]">{title}</span>
                <span className="block truncate text-xs text-slate-500">{text}</span>
              </span>
              <ArrowUpLeft className="h-4 w-4 text-[#14324a]/30 transition-colors group-hover:text-[#d9822b]" />
            </a>
          ))}
        </div>
      </section>

      <section className="rounded-3xl border border-[#14324a]/10 bg-[#fbf8f2] p-4 sm:p-5" aria-labelledby="manager-children-title">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 id="manager-children-title" className="text-lg font-bold text-[#14324a]">כל ילדי הארגון</h2>
            <p className="text-xs text-slate-500">רשימה מתוך הארגון הזה בלבד. תיקים פרטיים של מטפלים אינם מוצגים כאן.</p>
          </div>
          <label className="relative block md:w-72">
            <span className="sr-only">חיפוש ילד</span>
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="חיפוש לפי שם, כיתה או סטטוס"
              className="w-full rounded-xl border border-[#14324a]/15 bg-white py-2.5 ps-9 pe-11 text-sm outline-none transition-colors focus:border-[#f2a65a] focus:ring-2 focus:ring-[#f2a65a]/30"
              data-testid="input-search-organization-children"
            />
            {query ? (
              <button type="button" onClick={() => setQuery("")} aria-label="ניקוי חיפוש" className="absolute end-1 top-1/2 inline-flex h-10 w-10 min-h-[40px] min-w-[40px] -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-slate-700" data-testid="button-clear-search">
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </label>
        </div>

        {classes.length > 1 ? (
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="סינון לפי כיתה">
            <FilterChip active={classFilter === null} onClick={() => setClassFilter(null)} label={`הכל · ${childrenList.length}`} testId="filter-class-all" />
            {classes.map((item) => (
              <FilterChip key={item.id} active={classFilter === item.id} onClick={() => setClassFilter(classFilter === item.id ? null : item.id)} label={`${item.name} · ${item.count}${item.isActive ? "" : " · מאורכבת"}`} testId={`filter-class-${item.id}`} />
            ))}
          </div>
        ) : null}

        <div className="mt-4">
          {childrenList.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#14324a]/20 p-6 text-center">
              <p className="font-semibold text-[#14324a]">עדיין אין ילדים בארגון</p>
              <p className="mt-1 text-sm text-slate-500">אפשר להוסיף ילדים ולשייך אנשי מקצוע במרחב הניהול.</p>
              <a href={workspaceSectionPath(organization.id, "children")} className="mt-3 inline-flex rounded-xl bg-[#14324a] px-4 py-2 text-sm font-semibold text-[#f4efe6]" data-testid="link-empty-add-children">
                מעבר לניהול ילדים
              </a>
            </div>
          ) : filtered.length === 0 ? (
            <p className="rounded-2xl bg-white p-5 text-center text-sm text-slate-500" data-testid="text-no-search-results">לא נמצאו ילדים התואמים לחיפוש.</p>
          ) : (
            <ul className="divide-y divide-[#14324a]/8 overflow-hidden rounded-2xl border border-[#14324a]/10 bg-white">
              {filtered.map((child) => {
                const updated = formatUpdated(child.updated_at);
                return (
                  <li key={child.id}>
                    <Link
                      to={organizationChildPath(organization.id, child.id)}
                      className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[#f2a65a]/10 focus-visible:bg-[#f2a65a]/10 focus-visible:outline-none"
                      data-testid={`link-open-organization-patient-${child.id}`}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#5fb4a8]/20 text-sm font-bold text-[#14324a]">
                        {child.name.trim().charAt(0) || "?"}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-slate-900">{child.name}</span>
                        <span className="block truncate text-xs text-slate-500">
                          {[child.class_name ? `כיתה ${child.class_name}` : null, child.age ? `${child.age} שנים` : null].filter(Boolean).join(" · ") || "ללא פרטי כיתה"}
                        </span>
                      </span>
                      {child.status ? <span className="hidden rounded-full bg-[#14324a]/5 px-2.5 py-1 text-xs text-[#14324a] sm:inline">{child.status}</span> : null}
                      {updated ? <span className="hidden w-16 text-left text-xs text-slate-400 md:inline">{updated}</span> : null}
                      <ArrowLeft className="h-4 w-4 text-slate-300 transition-colors group-hover:text-[#d9822b]" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value, testId, className = "" }: { label: string; value: string; testId: string; className?: string }) {
  return (
    <div className={`border-white/10 px-5 py-4 [&:not(:first-child)]:border-r ${className}`}>
      <dt className="text-xs text-white/60">{label}</dt>
      <dd className="mt-0.5 font-mono text-2xl font-bold tabular-nums" data-testid={testId}>{value}</dd>
    </div>
  );
}

function FilterChip({ active, onClick, label, testId }: { active: boolean; onClick: () => void; label: string; testId: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${active ? "bg-[#14324a] text-[#f4efe6]" : "bg-white text-[#14324a] ring-1 ring-[#14324a]/15 hover:ring-[#f2a65a]"}`}
      data-testid={testId}
    >
      {label}
    </button>
  );
}
