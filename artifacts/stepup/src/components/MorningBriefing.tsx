"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Sparkles, Loader2, Coffee, ChevronLeft, Calendar, FileText, AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { invokeSmartContent } from '@/lib/smartContent';

interface BriefingData {
  greeting: string;
  insight: string;
}

interface MorningBriefingProps {
  therapistName?: string;
}

const MorningBriefing = ({ therapistName }: MorningBriefingProps) => {
  const [briefing, setBriefing] = useState<BriefingData | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [isFallback, setIsFallback] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [stats, setStats] = useState({
    todayPatients: [] as string[],
    unlockedSessionsCount: 0,
    pendingIepReviewsCount: 0
  });

  const fallbackBriefing = useCallback((): BriefingData => ({
    greeting: `בוקר טוב${therapistName ? ', ' + therapistName.split(' ')[0] : ''}!`,
    insight: "מוכן ליום טיפולים מקצועי ומוצלח. אל תשכח לעדכן תיעודים בסוף כל מפגש."
  }), [therapistName]);

  const loadBriefing = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // 1. Fetch children
      const { data: children } = await supabase
        .from('children')
        .select('id, name, schedule, created_at')
        .eq('therapist_id', user.id);

      const childList = children || [];
      const childIds = childList.map(c => c.id);

      // Today's patients
      const daysMap = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
      const todayName = daysMap[new Date().getDay()];
      const todayPatients = childList
        .filter(c => c.schedule?.some((s: any) => s.day === todayName))
        .map(c => c.name);

      // 2. Fetch unlocked sessions
      let unlockedSessionsCount = 0;
      if (childIds.length > 0) {
        const { count } = await supabase
          .from('sessions')
          .select('*', { count: 'exact', head: true })
          .in('child_id', childIds)
          .eq('is_locked', false);
        unlockedSessionsCount = count || 0;
      }

      // 3. Pending IEP reviews (created more than 6 months/180 days ago)
      const sixMonthsAgo = new Date();
      sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
      const pendingIepReviewsCount = childList.filter(c => new Date(c.created_at) < sixMonthsAgo).length;

      setStats({
        todayPatients,
        unlockedSessionsCount,
        pendingIepReviewsCount
      });

      // 4. Fetch AI Briefing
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
        // Real AI content arrived. Mark as fallback only if the engine flagged it.
        setBriefing(resultData);
        setIsFallback(Boolean(usedFallback));
      } else {
        // No usable AI content — use the local fallback and tell the user.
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
  }, [therapistName, fallbackBriefing]);

  useEffect(() => {
    loadBriefing();
  }, [loadBriefing]);

  const handleRetry = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    setRetrying(true);
    await loadBriefing();
    setRetrying(false);
  }, [loadBriefing]);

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
    <div className="space-y-4">
      {/* AI Briefing Card */}
      <Card className="border-none shadow-md bg-gradient-to-r from-primary/10 via-primary/5 to-transparent overflow-hidden relative group cursor-pointer">
        <div className="absolute top-0 right-0 p-2 opacity-10 group-hover:opacity-20 transition-opacity">
          <Coffee className="w-16 h-16 md:w-20 md:h-20 text-primary" />
        </div>
        <CardContent className="p-4 md:p-6 relative z-10">
          <div className="flex items-start justify-between gap-3 md:gap-4">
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
            <div className="bg-white/50 p-1.5 md:p-2 rounded-full self-center shrink-0">
              <ChevronLeft className="w-4 h-4 md:w-5 md:h-5 text-primary" />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Dynamic Action Stats Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Today's Schedule */}
        <Card className="border-none shadow-sm bg-white border border-slate-100 hover:shadow-md transition-shadow">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Calendar className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] text-slate-400 font-bold">מטופלים היום</p>
              <p className="text-xs md:text-sm font-black text-slate-800 truncate">
                {stats.todayPatients.length > 0 
                  ? stats.todayPatients.join(", ") 
                  : "אין מטופלים רשומים להיום"}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Unlocked Session Notes */}
        <Card className="border-none shadow-sm bg-white border border-slate-100 hover:shadow-md transition-shadow">
          <CardContent className="p-4 flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${stats.unlockedSessionsCount > 0 ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600'}`}>
              {stats.unlockedSessionsCount > 0 ? <AlertCircle className="w-4.5 h-4.5" /> : <CheckCircle2 className="w-4.5 h-4.5" />}
            </div>
            <div>
              <p className="text-[10px] text-slate-400 font-bold">תיעודים הממתינים לנעילה</p>
              <p className="text-xs md:text-sm font-black text-slate-800">
                {stats.unlockedSessionsCount > 0 
                  ? `${stats.unlockedSessionsCount} מפגשים פתוחים` 
                  : "כל התיעודים נעולים ומאובטחים"}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* IEP Reviews */}
        <Card className="border-none shadow-sm bg-white border border-slate-100 hover:shadow-md transition-shadow">
          <CardContent className="p-4 flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${stats.pendingIepReviewsCount > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'}`}>
              <FileText className="w-4.5 h-4.5" />
            </div>
            <div>
              <p className="text-[10px] text-slate-400 font-bold">תוכניות טיפול (תל"א) לעדכון</p>
              <p className="text-xs md:text-sm font-black text-slate-800">
                {stats.pendingIepReviewsCount > 0 
                  ? `${stats.pendingIepReviewsCount} תל"א דורשות סקירה` 
                  : "כל התוכניות מעודכנות"}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default MorningBriefing;
