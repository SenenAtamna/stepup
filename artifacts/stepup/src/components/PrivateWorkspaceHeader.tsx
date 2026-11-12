import React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Building2, Lock, UserRound } from "lucide-react";

type Props = {
  hasOrganization: boolean;
  patientCount: number | null;
  todayCount: number | null;
  unlockedCount: number | null;
  pendingIepCount: number | null;
};

/**
 * Private-practice context header. Visual language mirrors the manager
 * organization dashboard (navy / teal / warm amber). Every number comes from
 * the private hooks only; organization children are never counted here.
 */
export default function PrivateWorkspaceHeader({
  hasOrganization,
  patientCount,
  todayCount,
  unlockedCount,
  pendingIepCount,
}: Props) {
  const navigate = useNavigate();
  const fmt = (v: number | null) => (v === null ? "…" : String(v));
  return (
    <section
      className="relative overflow-hidden rounded-3xl bg-[#14324a] text-[#f4efe6] shadow-[0_18px_40px_-24px_rgba(20,50,74,0.7)]"
      data-testid="private-workspace-header"
      aria-labelledby="private-workspace-title"
    >
      <div aria-hidden className="pointer-events-none absolute -left-16 -top-24 h-64 w-64 rounded-full bg-[#5fb4a8]/20" />
      <div aria-hidden className="pointer-events-none absolute -bottom-28 left-1/3 h-56 w-56 rounded-full bg-[#f2a65a]/10" />
      <div className="relative flex flex-col gap-4 p-4 sm:p-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#5fb4a8] px-2.5 py-1 text-[#14324a]" data-testid="text-workspace-context">
              <Lock className="h-3 w-3" aria-hidden="true" />
              מרחב פרטי
            </span>
            <span className="rounded-full border border-white/20 px-2.5 py-1 text-white/80">מטופלים פרטיים בלבד</span>
          </div>
          <h1 id="private-workspace-title" className="mt-3 break-words text-2xl font-bold md:text-3xl">
            לוח העבודה הפרטי
          </h1>
          <p className="mt-1 text-sm text-white/70">לוח העבודה היומי שלך.</p>
          <p className="text-sm text-white/70">מטופלי ארגונים אינם מוצגים כאן.</p>
        </div>
        <button
          type="button"
          onClick={() => navigate("/organization")}
          className="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-white/25 px-4 py-2.5 text-sm font-semibold text-white/90 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a65a] lg:self-auto"
          data-testid="button-switch-to-organizations"
        >
          <Building2 className="h-4 w-4" aria-hidden="true" />
          {hasOrganization ? "מעבר למרחב הארגונים" : "ארגונים"}
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <dl className="relative grid grid-cols-2 border-t border-white/10 sm:grid-cols-4">
        <Stat label="מטופלים פרטיים" value={fmt(patientCount)} testId="stat-private-patients" />
        <Stat label="בלו״ז היום" value={fmt(todayCount)} testId="stat-private-today" />
        <Stat label="תיעודים פתוחים" value={fmt(unlockedCount)} testId="stat-private-unlocked" />
        <Stat label="תל״א לבדיקה" value={fmt(pendingIepCount)} testId="stat-private-iep" />
      </dl>
      {hasOrganization ? (
        <p className="relative flex items-center gap-2 border-t border-white/10 px-4 py-2.5 text-xs text-white/70 sm:px-6" data-testid="text-dual-context-note">
          <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          את/ה עובד/ת גם במסגרת ארגונית. המרחב הפרטי והארגוני נפרדים, והמעבר ביניהם נעשה רק בבחירתך.
        </p>
      ) : null}
    </section>
  );
}

function Stat({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="border-white/10 px-4 py-3 sm:px-5 [&:not(:first-child)]:border-r">
      <dt className="text-xs text-white/60">{label}</dt>
      <dd className="mt-0.5 font-mono text-xl font-bold tabular-nums" data-testid={testId}>{value}</dd>
    </div>
  );
}
