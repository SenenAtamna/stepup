"use client";

import React from 'react';
import { Card } from "@/components/ui/card";
import { Calendar, FileText, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { DashboardFilter } from '@/lib/therapist-work';
import { PwaInstallReminder } from "@/components/PwaInstallReminder";

export type BriefingFilter = DashboardFilter | "today";

interface MorningBriefingProps {
  todayPatients: string[];
  unlockedSessionsCount: number;
  pendingIepReviewsCount: number;
  activeFilter?: BriefingFilter;
  onFilter?: (filter: BriefingFilter) => void;
}

const MorningBriefing = ({
  todayPatients,
  unlockedSessionsCount,
  pendingIepReviewsCount,
  activeFilter,
  onFilter,
}: MorningBriefingProps) => {
  const chipClass = (id: BriefingFilter) =>
    `rounded-lg border bg-white text-right shadow-sm transition-shadow ${
      onFilter ? "hover:shadow-md" : ""
    } ${activeFilter === id ? "ring-2 ring-primary/40" : "border-slate-100"}`;

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Card className={chipClass("today")}>
          <button
            type="button"
            className="flex w-full items-center gap-3 p-3 text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-default"
            onClick={() => onFilter?.("today")}
            disabled={!onFilter}
            data-testid="button-briefing-today"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Calendar className="w-4 h-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-[10px] font-bold text-slate-400">מטופלים היום</span>
              <span className="block truncate text-xs font-black text-slate-800 md:text-sm">
                {todayPatients.length > 0
                  ? todayPatients.join(", ")
                  : "אין טיפולים מתוכננים להיום"}
              </span>
              <span className="mt-0.5 block text-[10px] text-primary">
                {todayPatients.length > 0
                  ? "למעבר ללו״ז של היום"
                  : "לפתיחת היומן ותכנון טיפול"}
              </span>
            </span>
          </button>
        </Card>

        <Card className={chipClass("unlocked")}>
          <button
            type="button"
            className="flex w-full items-center gap-3 p-3 text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-default"
            onClick={() => onFilter?.("unlocked")}
            disabled={!onFilter}
            data-testid="button-briefing-unlocked"
          >
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${unlockedSessionsCount > 0 ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600'}`}>
              {unlockedSessionsCount > 0 ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            </span>
            <span>
              <span className="block text-[10px] font-bold text-slate-400">תיעודים הממתינים לנעילה</span>
              <span className="block text-xs font-black text-slate-800 md:text-sm">
                {unlockedSessionsCount > 0
                  ? `${unlockedSessionsCount} מפגשים פתוחים`
                  : "כל התיעודים נעולים ומאובטחים"}
              </span>
              <span className="mt-0.5 block text-[10px] text-primary">לחצי כדי לסנן</span>
            </span>
          </button>
        </Card>

        <Card className={chipClass("iep_due")}>
          <button
            type="button"
            className="flex w-full items-center gap-3 p-3 text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-default"
            onClick={() => onFilter?.("iep_due")}
            disabled={!onFilter}
            data-testid="button-briefing-iep-due"
          >
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${pendingIepReviewsCount > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'}`}>
              <FileText className="w-4 h-4" />
            </span>
            <span>
              <span className="block text-[10px] font-bold text-slate-400">תוכניות טיפול (תל"א) לעדכון</span>
              <span className="block text-xs font-black text-slate-800 md:text-sm">
                {pendingIepReviewsCount > 0
                  ? `${pendingIepReviewsCount} תל"א דורשות סקירה`
                  : "כל התוכניות מעודכנות"}
              </span>
              <span className="mt-0.5 block text-[10px] text-primary">לחצי כדי לסנן</span>
            </span>
          </button>
        </Card>
      </div>
      <PwaInstallReminder
        placement="morning-briefing"
        className="justify-between"
      />
    </div>
  );
};

export default MorningBriefing;
