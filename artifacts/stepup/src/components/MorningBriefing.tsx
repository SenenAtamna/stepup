"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Sparkles, Loader2, Coffee, Calendar, FileText, AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { invokeSmartContent } from '@/lib/smartContent';
import type { DashboardFilter } from '@/lib/therapist-work';

interface BriefingData {
  greeting: string;
  insight: string;
}

export type BriefingFilter = DashboardFilter | "today";

interface MorningBriefingProps {
  therapistName?: string;
  todayPatients: string[];
  unlockedSessionsCount: number;
  pendingIepReviewsCount: number;
  activeFilter?: BriefingFilter;
  onFilter?: (filter: BriefingFilter) => void;
}

const MorningBriefing = ({
  therapistName,
  todayPatients,
  unlockedSessionsCount,
  pendingIepReviewsCount,
  activeFilter,
  onFilter,
}: MorningBriefingProps) => {
  const [briefing, setBriefing] = useState<BriefingData | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [isFallback, setIsFallback] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const fallbackBriefing = useCallback((): BriefingData => ({
    greeting: `בוקר טוב${therapistName ? ', ' + therapistName.split(' ')[0] : ''}!`,
    insight: "מוכן ליום טיפולים מקצועי ומוצלח. אל תשכח לעדכן תיעודים בסוף כל מפגש."
  }), [therapistName]);

  const loadBriefing = useCallback(async () => {
    try {
      const { data: response, error: invokeError } = await invokeSmartContent({
        type: 'briefing',
        clinicalData: {
          therapistName: therapistName?.split(' ')[0],
          todayPatientsCount: todayPatients.length,
          unlockedSessionsCount,
          pendingIepReviewsCount
        }
      });

      if (invokeError) throw invokeError;

      const resultData = response?.data || response;
      const usedFallback = response?.usedFallback || false;

      if (resultData && resultData.greeting && resultData.insight) {
        setBriefing(resultData);
        setIsFallback(Boolean(usedFallback));
      } else {
        setBriefing(fallbackBriefing());
        setIsFallback(true);
      }
    } catch (err) {
      console.error("Briefing loading error:", err);
      setBriefing(fallbackBriefing());
      setIsFallback(true);
    } finally {
      setLoadingStats(false);
    }
  }, [therapistName, todayPatients.length, unlockedSessionsCount, pendingIepReviewsCount, fallbackBriefing]);

  useEffect(() => {
    loadBriefing();
  }, [loadBriefing]);

  const handleRetry = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    setRetrying(true);
    await loadBriefing();
    setRetrying(false);
  }, [loadBriefing]);

  const chipClass = (id: BriefingFilter) =>
    `border-none shadow-sm bg-white border hover:shadow-md transition-shadow text-right w-full ${
      activeFilter === id ? "ring-2 ring-primary/40" : "border-slate-100"
    } ${onFilter ? "cursor-pointer" : ""}`;

  if (loadingStats || !briefing) {
    return (
      <Card className="border-none shadow-sm bg-gradient-to-r from-primary/5 to-transparent">
        <CardContent className="p-4 md:p-6 flex items-center gap-3 md:gap-4">
          <Loader2 className="w-4 h-4 md:w-5 md:h-5 animate-spin text-primary" />
          <p className="text-xs md:text-sm text-slate-500">מכין לך את תקציר הבוקר...</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <Card className="border-none shadow-md bg-gradient-to-r from-primary/10 via-primary/5 to-transparent overflow-hidden relative">
        <div className="absolute top-0 right-0 p-2 opacity-10">
          <Coffee className="w-16 h-16 md:w-20 md:h-20 text-primary" />
        </div>
        <CardContent className="p-3 md:p-4 relative z-10">
          <div className="space-y-1.5 md:space-y-2">
            <div className="flex items-center gap-2 text-primary font-bold text-sm md:text-base">
              <Sparkles className="w-3 h-3 md:w-4 md:h-4 animate-pulse" />
              <span>{briefing.greeting}</span>
            </div>
            <p className="text-slate-600 text-xs md:text-sm leading-relaxed max-w-2xl">
              {briefing.insight}
            </p>
            {isFallback && (
              <button
                type="button"
                onClick={handleRetry}
                disabled={retrying}
                className="flex items-center gap-1.5 text-[10px] md:text-xs text-amber-600 hover:text-amber-700 transition-colors disabled:opacity-60"
              >
                {retrying ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <AlertCircle className="w-3 h-3" />
                )}
                <span>המנוע החכם אינו זמין כעת — מוצג תקציר כללי.</span>
                <span className="inline-flex items-center gap-1 font-semibold underline underline-offset-2">
                  <RefreshCw className="w-3 h-3" />
                  נסה שוב
                </span>
              </button>
            )}
          </div>
        </CardContent>
      </Card>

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
    </div>
  );
};

export default MorningBriefing;
