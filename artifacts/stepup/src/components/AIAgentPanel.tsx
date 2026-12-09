import React, { useState, useEffect, useCallback } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  BrainCircuit,
  AlertTriangle,
  RefreshCw,
  FileText,
  Bell,
  ShieldCheck,
  AlertCircle,
  Loader2,
  Sparkles,
  Zap,
} from "lucide-react";
import { useAIReports } from "@/hooks/use-ai-reports";
import AIReportCard from "./AIReportCard";
import AIInsightAlert from "./AIInsightAlert";
import { supabase } from "@/lib/supabase";
import { invokeSmartContent } from "@/lib/smartContent";
import { showSuccess, showError, showInfo } from "@/utils/toast";
import { GOAL_BANK } from "@/utils/goal-bank";
import type { IepPdfChild } from "@/utils/iep-pdf";
import { getProgressPanelState } from "@/lib/progress-panel-state";

interface AIAgentPanelProps {
  childId: string;
  childName: string;
  profession?: string;
  gender?: string;
  reportShareAuthorId?: string;
  child?: IepPdfChild;
  hideClinicalDisclaimer?: boolean;
  compactPrivateActions?: boolean;
  documentedSessionCount: number;
  sessionCountLoading?: boolean;
}

const AIAgentPanel: React.FC<AIAgentPanelProps> = ({
  childId,
  childName,
  profession,
  reportShareAuthorId,
  child,
  hideClinicalDisclaimer = false,
  compactPrivateActions = false,
  documentedSessionCount,
  sessionCountLoading = false,
}) => {
  const {
    reports,
    insights,
    loading,
    error,
    fetchData,
    markInsightAsRead,
    markReportAsRead,
  } = useAIReports(childId);

  const [analyzing, setAnalyzing] = useState(false);
  const [activeTab, setActiveTab] = useState("status");
  const [pollCount, setPollCount] = useState(0);
  const { latestProgressReport, activeInsights, status: progressStatus } = getProgressPanelState(
    reports,
    insights,
    documentedSessionCount,
    sessionCountLoading,
  );
  const unreadInsights = activeInsights.filter((insight) => !insight.is_read);
  const criticalInsights = activeInsights.filter((insight) => insight.severity === "critical");
  const warningInsights = activeInsights.filter((insight) => insight.severity === "warning");

  useEffect(() => {
    if (loading) return;
    if (reports.length > 0 || insights.length > 0) return;
    if (pollCount >= 6) return;

    const timer = setTimeout(() => {
      fetchData();
      setPollCount((c) => c + 1);
    }, 5000);

    return () => clearTimeout(timer);
  }, [loading, reports.length, insights.length, pollCount, fetchData]);

  const handleReanalyze = useCallback(async () => {
    if (sessionCountLoading || documentedSessionCount < 3) {
      showInfo("יש לתעד לפחות שלושה מפגשים לפני ניתוח התקדמות");
      return;
    }
    setAnalyzing(true);
    showInfo("הניתוח מתבצע ברקע... התוצאות יופיעו בעוד כדקה");
    try {
      const { data: response, error: invokeError } = await invokeSmartContent({
        type: "progress_check",
        childId,
        profession,
        goalBank: GOAL_BANK,
      });

      if (invokeError) {
        console.error("[AIAgentPanel] Invoke error:", invokeError);
        throw new Error(invokeError.message || "שגיאה בניתוח");
      }

      if (!response) {
        throw new Error("לא התקבלה תשובה מהשרת");
      }

      const resultData = response?.data ?? response;
      const usedFallback = response?.usedFallback || false;
      const hasError = response?.error || !resultData;

      if (hasError) {
        throw new Error(response?.error || "הניתוח נכשל");
      }

      if (usedFallback || !resultData) {
        showSuccess("הניתוח הושלם (תוצאות חלקיות)");
      } else {
        showSuccess("הניתוח הושלם בהצלחה");
      }

      await fetchData();
    } catch (err: any) {
      console.error("[AIAgentPanel] Reanalyze error:", err);
      showError(err.message || "שגיאה בניתוח מחדש");
    } finally {
      setAnalyzing(false);
    }
  }, [childId, profession, fetchData, documentedSessionCount, sessionCountLoading]);

  const statusConfig = {
    good: {
      color: "bg-emerald-50 border-emerald-200 text-emerald-900",
      icon: <ShieldCheck className="w-5 h-5 text-emerald-600" />,
      title: "התקדמות טובה",
      message: "המטופל מראה התקדמות עקבית. המשך בעבודה הנוכחית.",
    },
    warning: {
      color: "bg-amber-50 border-amber-200 text-amber-900",
      icon: <AlertTriangle className="w-5 h-5 text-amber-600" />,
      title: "שים לב",
      message: "יש תובנות הדורשות תשומת לב. בדוק את ההתראות למטה.",
    },
    critical: {
      color: "bg-rose-50 border-rose-200 text-rose-900",
      icon: <AlertCircle className="w-5 h-5 text-rose-600" />,
      title: "דורש התערבות",
      message: "זוהו קשיים המחייבים שינוי באסטרטגיה הטיפולית.",
    },
    neutral: {
      color: "bg-slate-50 border-slate-200 text-slate-800",
      icon: <AlertCircle className="w-5 h-5 text-slate-500" />,
      title: "אין עדיין בסיס לקביעת מצב",
      message: "יש להסתמך על תיעוד המפגשים; היעדר התראה אינו מעיד כשלעצמו על התקדמות.",
    },
  };

  const status = statusConfig[progressStatus];

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <div className="grid grid-cols-3 gap-3">
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-red-200 bg-red-50">
        <CardContent className="p-6 text-center">
          <AlertTriangle className="w-8 h-8 text-red-500 mx-auto mb-2" />
          <p className="text-sm text-red-700">שגיאה בטעינת נתוני העוזר החכם</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={fetchData}>
            נסה שוב
          </Button>
        </CardContent>
      </Card>
    );
  }

  const hasFallbackReports = reports.some((r) => r.ai_model?.includes("fallback"));

  return (
    <div className="space-y-4 md:space-y-6">
      <Card className={`border ${status.color} overflow-hidden`}>
        <CardContent className="p-4 md:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-white/60 rounded-2xl shrink-0">
                {status.icon}
              </div>
              <div className="min-w-0">
                <h3 className="text-sm md:text-base font-bold">{status.title}</h3>
                <p className="text-xs md:text-sm opacity-80 mt-0.5">{status.message}</p>
                <div className="flex flex-wrap gap-2 mt-3">
                  {criticalInsights.length > 0 && (
                    <Badge className="bg-rose-100 text-rose-700 text-[10px]">
                      {criticalInsights.length} התראות חמורות
                    </Badge>
                  )}
                  {warningInsights.length > 0 && (
                    <Badge className="bg-amber-100 text-amber-700 text-[10px]">
                      {warningInsights.length} התראות
                    </Badge>
                  )}
                  {unreadInsights.length > 0 && (
                    <Badge className="bg-primary/10 text-primary text-[10px]">
                      {unreadInsights.length} חדשות
                    </Badge>
                  )}
                  {hasFallbackReports && (
                    <Badge className="bg-slate-100 text-slate-600 text-[10px] gap-1">
                      <Zap className="w-3 h-3" />
                      חלק מהדוחות נוצרו במצב חלופי
                    </Badge>
                  )}
                </div>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="shrink-0 gap-1 text-[10px] md:text-xs h-8"
              onClick={handleReanalyze}
              disabled={analyzing || sessionCountLoading || documentedSessionCount < 3}
            >
              {analyzing ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <RefreshCw className="w-3 h-3" />
              )}
              נתח מחדש
            </Button>
          </div>
        </CardContent>
      </Card>

      {reports.length === 0 && insights.length === 0 && pollCount > 0 && pollCount < 6 && (
        <div className="flex items-center gap-2 text-xs text-slate-400 bg-slate-50 rounded-xl p-3">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          מחפש נתונים חכמים... (נסיון {pollCount}/6)
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="w-full grid grid-cols-3 h-11 md:h-12 rounded-xl bg-slate-100 p-1">
          <TabsTrigger
            value="status"
            className="text-[10px] md:text-xs rounded-lg gap-1 data-[state=active]:bg-white data-[state=active]:shadow-sm"
          >
            <Sparkles className="w-3 h-3 md:w-3.5 md:h-3.5" />
            סטטוס
          </TabsTrigger>
          <TabsTrigger
            value="history"
            className="text-[10px] md:text-xs rounded-lg gap-1 data-[state=active]:bg-white data-[state=active]:shadow-sm"
          >
            <FileText className="w-3 h-3 md:w-3.5 md:h-3.5" />
            היסטוריה
            {reports.length > 0 && (
              <span className="bg-slate-200 text-slate-600 text-[9px] px-1.5 py-0.5 rounded-full">
                {reports.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger
            value="alerts"
            className="text-[10px] md:text-xs rounded-lg gap-1 data-[state=active]:bg-white data-[state=active]:shadow-sm"
          >
            <Bell className="w-3 h-3 md:w-3.5 md:h-3.5" />
            התראות
          {activeInsights.length > 0 && (
              <span className="bg-slate-200 text-slate-600 text-[9px] px-1.5 py-0.5 rounded-full">
                {activeInsights.length}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="status" className="mt-4 space-y-4">
          {latestProgressReport === undefined ? (
            <div className="text-center py-10 md:py-12 bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200">
              <BrainCircuit className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm text-slate-500 font-medium">
                {documentedSessionCount < 3
                  ? "אין עדיין מספיק מפגשים לניתוח מגמות — נדרשים לפחות 3 מפגשים מתועדים"
                  : "עדיין אין ניתוח התקדמות"}
              </p>
              <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto">
                {documentedSessionCount < 3
                  ? `תועדו ${documentedSessionCount} מפגשים. אפשר להפיק סיכום קצר לאחר מפגש אחד, אך ניתוח מגמות זמין משלושה מפגשים.`
                  : "אפשר להריץ ניתוח לאחר תיעוד של לפחות שלושה מפגשים."}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4 gap-1 text-xs"
                onClick={handleReanalyze}
                disabled={analyzing || sessionCountLoading || documentedSessionCount < 3}
              >
                {analyzing ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Sparkles className="w-3 h-3" />
                )}
                נתח עכשיו
              </Button>
            </div>
          ) : (
            <>
              {activeInsights.slice(0, 5).map((insight) => (
                <AIInsightAlert
                  key={insight.id}
                  insight={insight}
                  onMarkAsRead={markInsightAsRead}
                  hideUnreadDot={compactPrivateActions}
                />
              ))}
              {reports.slice(0, 3).map((report) => (
                <AIReportCard
                  key={report.id}
                  report={report}
                  child={child}
                  onMarkAsRead={markReportAsRead}
                  canShare={report.therapist_id === reportShareAuthorId && report.type !== "alert"}
                  hideClinicalDisclaimer={hideClinicalDisclaimer}
                  compactPrivateActions={compactPrivateActions}
                />
              ))}
            </>
          )}
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          {reports.length === 0 ? (
            <div className="text-center py-10 md:py-12 bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200">
              <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm text-slate-500 font-medium">אין דוחות בהיסטוריה</p>
            </div>
          ) : (
            <ScrollArea className="h-[500px]">
              <div className="space-y-3">
                {reports.map((report) => (
                  <AIReportCard
                    key={report.id}
                    report={report}
                    child={child}
                    onMarkAsRead={markReportAsRead}
                    canShare={report.therapist_id === reportShareAuthorId && report.type !== "alert"}
                    hideClinicalDisclaimer={hideClinicalDisclaimer}
                    compactPrivateActions={compactPrivateActions}
                  />
                ))}
              </div>
            </ScrollArea>
          )}
        </TabsContent>

        <TabsContent value="alerts" className="mt-4">
          {activeInsights.length === 0 ? (
            <div className="text-center py-10 md:py-12 bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200">
              <AlertCircle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm text-slate-500 font-medium">אין התראות מהניתוח האחרון</p>
              <p className="text-xs text-slate-400 mt-1">
                היעדר התראה אינו מעיד כשלעצמו על התקדמות; יש לעיין בתיעוד המקצועי.
              </p>
            </div>
          ) : (
            <ScrollArea className="h-[500px]">
              <div className="space-y-3">
                {activeInsights.map((insight) => (
                  <AIInsightAlert
                    key={insight.id}
                    insight={insight}
                    onMarkAsRead={markInsightAsRead}
                    hideUnreadDot={compactPrivateActions}
                  />
                ))}
              </div>
            </ScrollArea>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default AIAgentPanel;