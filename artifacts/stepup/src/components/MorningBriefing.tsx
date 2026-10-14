"use client";

import React from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Calendar, FileText, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { DashboardFilter } from '@/lib/therapist-work';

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
    `border-none shadow-sm bg-white border hover:shadow-md transition-shadow text-right w-full ${
      activeFilter === id ? "ring-2 ring-primary/40" : "border-slate-100"
    } ${onFilter ? "cursor-pointer" : ""}`;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <Card className={chipClass("today")} onClick={() => onFilter?.("today")}>
          <CardContent className="p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] text-slate-400 font-bold">מטופלים היום</p>
              <p className="text-xs md:text-sm font-black text-slate-800 truncate">
                {todayPatients.length > 0
                  ? todayPatients.join(", ")
                  : "אין מטופלים רשומים להיום"}
              </p>
              <p className="text-[10px] text-primary mt-0.5">לחצי כדי לעבור ללו״ז</p>
            </div>
          </CardContent>
        </Card>

        <Card className={chipClass("unlocked")} onClick={() => onFilter?.("unlocked")}>
          <CardContent className="p-3 flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${unlockedSessionsCount > 0 ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600'}`}>
              {unlockedSessionsCount > 0 ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            </div>
            <div>
              <p className="text-[10px] text-slate-400 font-bold">תיעודים הממתינים לנעילה</p>
              <p className="text-xs md:text-sm font-black text-slate-800">
                {unlockedSessionsCount > 0
                  ? `${unlockedSessionsCount} מפגשים פתוחים`
                  : "כל התיעודים נעולים ומאובטחים"}
              </p>
              <p className="text-[10px] text-primary mt-0.5">לחצי כדי לסנן</p>
            </div>
          </CardContent>
        </Card>

        <Card className={chipClass("iep_due")} onClick={() => onFilter?.("iep_due")}>
          <CardContent className="p-3 flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${pendingIepReviewsCount > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'}`}>
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[10px] text-slate-400 font-bold">תוכניות טיפול (תל"א) לעדכון</p>
              <p className="text-xs md:text-sm font-black text-slate-800">
                {pendingIepReviewsCount > 0
                  ? `${pendingIepReviewsCount} תל"א דורשות סקירה`
                  : "כל התוכניות מעודכנות"}
              </p>
              <p className="text-[10px] text-primary mt-0.5">לחצי כדי לסנן</p>
            </div>
          </CardContent>
        </Card>
    </div>
  );
};

export default MorningBriefing;
