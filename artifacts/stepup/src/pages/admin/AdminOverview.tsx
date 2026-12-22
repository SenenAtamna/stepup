import React, { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Users,
  Building2,
  AlertTriangle,
  Clock,
  UserPlus,
  Settings,
  Banknote,
  MessageCircle,
  Sparkles,
  FolderOpen,
  Loader2,
  Smartphone,
  Activity,
} from "lucide-react";
import { useAdminStats } from "@/hooks/use-admin-stats";
import {
  useAdminAIUsage,
  type AdminAIUsagePayload,
  type AdminAIUsageTherapist,
} from "@/hooks/use-admin-ai-usage";
import { useJoinRequests } from "@/hooks/use-join-requests";
import { useAllTherapists, TherapistRow } from "@/hooks/use-all-therapists";
import { useOrganizations } from "@/hooks/use-organizations";
import { useNavigate } from "react-router-dom";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";
import { ApproveJoinRequestDialog } from "@/components/ApproveJoinRequestDialog";
import { EditUserSubscriptionDialog } from "@/components/EditUserSubscriptionDialog";
import ConfirmDeleteDialog from "@/components/ConfirmDeleteDialog";
import { AdminDataError } from "@/components/AdminDataError";
import { AdminAIUsageCapEditor } from "@/components/admin/AdminAIUsageCapEditor";
import { AdminActivationFunnel } from "@/components/admin/AdminActivationFunnel";
import { formatAppDate } from "@/lib/utils";
import { whatsAppUrlForNumber } from "@/lib/admin-help";
import {
  isExpired,
  isExpiringSoon,
  paymentMethodLabel,
  paymentStatusLabel,
  subscriptionStatusLabel,
} from "@/lib/admin-catalog";

const AI_USAGE_TYPE_LABELS: Record<string, string> = {
  initial_iep: "יצירת תל״א",
  annual_work_plan: "תוכנית עבודה שנתית",
  adaptive_session_preparation: "הכנת מפגש",
  goal_recommendations: "המלצות למטרות",
  organization_iep_draft: "טיוטת תל״א ארגונית",
  organization_parent_conversation_draft: "טיוטת שיחת הורים",
  organization_parent_update: "עדכון להורים",
  organization_treatment_summary: "סיכום טיפול",
  session_note_improvement: "שיפור תיעוד מפגש",
  parent_snapshot: "עדכון להורים",
  progress_check: "בדיקת התקדמות",
};

function aiUsageTypeLabel(type: string): string {
  return AI_USAGE_TYPE_LABELS[type] || "פעילות נוספת";
}

function capUsageLabel(
  cap: AdminAIUsageTherapist["capStatus"],
  period: "daily" | "monthly",
) {
  if (!cap) return "—";
  if (cap.adminExempt) return "פטור מנהל/ת";
  const window = cap[period];
  const state = window.exceeded
    ? "חריגה"
    : window.nearLimit
      ? "קרוב למכסה"
      : "בתוך המכסה";
  return `${window.utilizationPercent}% · ${state}`;
}

function WhatsAppButton({ phone, name }: { phone?: string; name: string }) {
  const href = phone
    ? whatsAppUrlForNumber(phone, `שלום ${name}, בנוגע ל-StepUp`)
    : null;
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center justify-center h-8 w-8 rounded-md text-emerald-700 hover:bg-emerald-50"
      title="וואטסאפ"
    >
      <MessageCircle className="w-4 h-4" />
    </a>
  );
}

function TherapistActionRow({
  therapist,
  onSuccess,
  subtitle,
  badge,
  badgeClass,
}: {
  therapist: TherapistRow;
  onSuccess: () => void;
  subtitle: string;
  badge: string;
  badgeClass: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-1 rounded-lg hover:bg-slate-50">
      <EditUserSubscriptionDialog therapist={therapist} onSuccess={onSuccess}>
        <button
          type="button"
          className="flex-1 min-w-0 text-right flex items-center justify-between py-2 px-2 gap-2 rounded-lg"
        >
          <div className="min-w-0">
            <p className="text-sm font-bold truncate">{therapist.full_name}</p>
            <p className="text-xs text-slate-500 truncate">{subtitle}</p>
            <p className="text-xs text-slate-400">
              מטופלים: {therapist.child_count}
            </p>
          </div>
          <Badge className={`${badgeClass} max-w-[45%] shrink-0 whitespace-normal text-center leading-tight`}>{badge}</Badge>
        </button>
      </EditUserSubscriptionDialog>
      <WhatsAppButton phone={therapist.phone} name={therapist.full_name} />
    </div>
  );
}

const AdminOverview = () => {
  const [systemHealth, setSystemHealth] = useState<{
    last24Hours: { successful: number; prerequisites: number; systemFailures: number; stuck: number };
    last7Days: { successful: number; prerequisites: number; systemFailures: number; stuck: number };
  } | null>(null);
  const [systemHealthLoading, setSystemHealthLoading] = useState(true);
  useEffect(() => {
    let mounted = true;
    const fetchSystemHealth = async () => {
      const { data, error } = await invokeApi("admin/system-health", {}, { method: "GET" });
      if (!mounted) return;
      setSystemHealth(!error && data?.last24Hours && data?.last7Days ? data : null);
      setSystemHealthLoading(false);
    };
    void fetchSystemHealth();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void fetchSystemHealth();
    }, 60_000);
    window.addEventListener("focus", fetchSystemHealth);
    return () => {
      mounted = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", fetchSystemHealth);
    };
  }, []);
  const {
    stats,
    loading,
    error: statsError,
    refetch: refetchStats,
  } = useAdminStats();
  const {
    pending,
    loading: requestsLoading,
    refetch: refetchRequests,
  } = useJoinRequests();
  const {
    therapists,
    loading: therapistsLoading,
    error: therapistsError,
    pwaSummary,
    pwaTelemetryAvailable,
    refetch: refetchTherapists,
  } = useAllTherapists();
  const { organizations } = useOrganizations();
  const [aiUsageExpanded, setAiUsageExpanded] = useState(false);
  const [queuesExpanded, setQueuesExpanded] = useState(false);
  const {
    summary: aiUsage,
    events: aiUsageEvents,
    loading: aiUsageLoading,
    error: aiUsageError,
    refetch: refetchAIUsage,
    fetchUsage: fetchAIUsage,
    updateCaps: updateAIUsageCaps,
  } = useAdminAIUsage({ enabled: aiUsageExpanded });
  const navigate = useNavigate();
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [therapistFolder, setTherapistFolder] =
    useState<AdminAIUsagePayload | null>(null);
  const [therapistFolderId, setTherapistFolderId] = useState<string | null>(null);
  const [therapistFolderLoading, setTherapistFolderLoading] = useState<string | null>(null);
  const [capEditorUserId, setCapEditorUserId] = useState("");
  const [capEditorUser, setCapEditorUser] = useState<AdminAIUsageTherapist | null>(null);
  const [capEditorLoading, setCapEditorLoading] = useState(false);

  const openTherapistFolder = async (therapistId: string) => {
    if (therapistFolderId === therapistId) {
      setTherapistFolder(null);
      setTherapistFolderId(null);
      return;
    }
    setTherapistFolderId(therapistId);
    setTherapistFolderLoading(therapistId);
    try {
      setTherapistFolder(await fetchAIUsage(therapistId));
    } catch (error: any) {
      showError(error?.message || "לא ניתן לטעון את תיק השימוש של המטפל/ת");
    } finally {
      setTherapistFolderLoading(null);
    }
  };

  const loadCapEditorUser = async (therapistId: string) => {
    setCapEditorUserId(therapistId);
    setCapEditorUser(null);
    if (!therapistId) return;
    setCapEditorLoading(true);
    try {
      const payload = await fetchAIUsage(therapistId);
      const selected = payload.summary.byTherapist.find(
        (entry) => entry.therapistId === therapistId,
      );
      setCapEditorUser(selected ?? null);
      if (!selected) showError("לא ניתן לטעון את נתוני המכסה של המשתמש/ת");
    } catch (error: any) {
      showError(error?.message || "לא ניתן לטעון את נתוני המכסה כרגע");
    } finally {
      setCapEditorLoading(false);
    }
  };

  const saveCapEditorUser = async (input: {
    therapistId: string;
    dailyTokenCap: number | null;
    monthlyTokenCap: number | null;
  }) => {
    await updateAIUsageCaps(input);
    const payload = await fetchAIUsage(input.therapistId);
    const selected = payload.summary.byTherapist.find(
      (entry) => entry.therapistId === input.therapistId,
    );
    setCapEditorUser(selected ?? null);
  };

  const expired = therapists.filter((t) =>
    isExpired(t.subscription_expires_at, t.subscription_status),
  );
  const expiredIds = new Set(expired.map((t) => t.id));
  const unpaid = therapists.filter(
    (t) =>
      !expiredIds.has(t.id) &&
      (t.payment_status === "unpaid" || t.payment_status === "pending"),
  );
  const unpaidIds = new Set(unpaid.map((t) => t.id));
  const expiringSoon = therapists.filter(
    (t) =>
      !expiredIds.has(t.id) &&
      !unpaidIds.has(t.id) &&
      isExpiringSoon(t.subscription_expires_at),
  );

  const statusCounts = therapists.reduce(
    (acc, t) => {
      const key = t.subscription_status || "free";
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );

  const newest = [...therapists]
    .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))
    .slice(0, 5);

  const rejectTarget = pending.find((r) => r.id === rejectId);
  const therapistsReady = !therapistsLoading && !therapistsError;

  const rejectRequest = async () => {
    if (!rejectId) return;
    const { error } = await invokeApi("admin/join-requests", {
      action: "reject",
      id: rejectId,
    });
    if (error) {
      showError(error.message);
      return;
    }
    showSuccess("הבקשה נדחתה");
    refetchRequests();
  };

  const queueCards = [
    {
      id: "queue-joins",
      label: "בקשות ממתינות",
      value: pending.length,
      icon: UserPlus,
      color: "bg-rose-50 text-rose-600",
    },
    ...(therapistsReady
      ? [
          {
            id: "queue-expired",
            label: "פג תוקף",
            value: expired.length,
            icon: AlertTriangle,
            color: "bg-rose-50 text-rose-600",
          },
          {
            id: "queue-unpaid",
            label: "ממתינים לתשלום",
            value: unpaid.length,
            icon: Banknote,
            color: "bg-slate-100 text-slate-700",
          },
          {
            id: "queue-expiring",
            label: "עומדים לפוג",
            value: expiringSoon.length,
            icon: Clock,
            color: "bg-amber-50 text-amber-600",
          },
        ]
      : []),
  ];

  const scrollTo = (id: string) => {
    document
      .getElementById(id)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const openQueue = (id: string) => {
    setQueuesExpanded(true);
    window.setTimeout(() => scrollTo(id), 0);
  };

  return (
    <div className="min-w-0 space-y-6" dir="rtl">
      <div className="flex min-w-0 flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900">
            מה דורש טיפול היום
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            בקשות, תשלום ותוקף מנוי — בלי לעבור בין מסכים
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => navigate("/admin/users")}>
            ניהול משתמשים
          </Button>
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => navigate("/admin/settings")}>
            <Settings className="w-4 h-4 ml-1" />
            הגדרות מנוי
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {queueCards.map((card) => (
          <Card
            key={card.id}
            className="cursor-pointer hover:shadow-md transition-all border-none"
            onClick={() => openQueue(card.id)}
          >
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 font-medium">
                    {card.label}
                  </p>
                  <p className="text-2xl font-bold text-slate-900 mt-1">
                    {card.value}
                  </p>
                </div>
                <div className={`p-2.5 rounded-xl ${card.color}`}>
                  <card.icon className="w-4 h-4" />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="border-none" data-testid="admin-pwa-summary">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-teal-50 p-2.5 text-teal-700">
              <Smartphone className="h-5 w-5" />
            </span>
            <div>
              <p className="font-semibold text-slate-900">התקנות אפליקציה (PWA)</p>
              {pwaTelemetryAvailable && pwaSummary ? (
                <p className="text-sm text-slate-500">
                  {pwaSummary.totalPwaInstalledUsers} מתוך {pwaSummary.verifiedTherapists} מטפלות ·{" "}
                  {pwaSummary.installationRatePercent}%
                </p>
              ) : (
                <p className="text-sm text-slate-500">נתוני התקנה אינם זמינים כרגע</p>
              )}
            </div>
          </div>
          {pwaTelemetryAvailable && pwaSummary ? (
            <div className="flex flex-col gap-1 text-sm text-slate-600 sm:items-end" data-testid="admin-pwa-breakdown">
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span>iPhone: {pwaSummary.iosCount}</span>
                <span>Android: {pwaSummary.androidCount}</span>
                {pwaSummary.desktopCount > 0 ? (
                  <span>מחשב: {pwaSummary.desktopCount}</span>
                ) : null}
              </div>
              {pwaSummary.adminInstalledCount > 0 ? (
                <p className="text-xs text-slate-500" data-testid="admin-pwa-admin-count">
                  התקנות בחשבונות הנהלה: {pwaSummary.adminInstalledCount}
                </p>
              ) : null}
            </div>
          ) : (
            <Button variant="outline" size="sm" onClick={() => void refetchTherapists()}>
              רענון
            </Button>
          )}
        </CardContent>
      </Card>

      <Card className="border-none" data-testid="admin-system-health" dir="rtl">
        <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3">
          <CardTitle className="flex items-center gap-2 text-base font-bold">
            <Activity className="h-4 w-4 text-teal-700" />
            בריאות המערכת
          </CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate("/admin/alerts")}
            data-testid="button-open-system-alerts"
          >
            פתיחת התראות
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {systemHealthLoading && !systemHealth ? (
            <Skeleton className="h-16 w-full" />
          ) : systemHealth ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {([
                ["24 השעות האחרונות", systemHealth.last24Hours],
                ["7 הימים האחרונים", systemHealth.last7Days],
              ] as const).map(([label, metrics]) => (
                <div key={label} className="rounded-xl bg-slate-50 p-3" data-testid={`system-health-${label.startsWith("24") ? "24h" : "7d"}`}>
                  <p className="mb-2 text-sm font-semibold text-slate-800">{label}</p>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span>משימות שהצליחו</span><strong>{metrics.successful.toLocaleString("he-IL")}</strong>
                    <span>תנאי קדם</span><strong>{metrics.prerequisites.toLocaleString("he-IL")}</strong>
                    <span>תקלות מערכת</span><strong>{metrics.systemFailures.toLocaleString("he-IL")}</strong>
                    <span>משימות תקועות</span><strong>{metrics.stuck.toLocaleString("he-IL")}</strong>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500" role="status">
              נתוני בריאות המערכת אינם זמינים כרגע.
            </p>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2 text-xs">
        {therapistsReady
          ? [
              { key: "active", fallback: "פעיל" },
              { key: "expired", fallback: "פג תוקף" },
              { key: "cancelled", fallback: "מבוטל" },
            ].map((item) => (
              <Badge key={item.key} variant="outline" className="px-3 py-1">
                {subscriptionStatusLabel(item.key)} ·{" "}
                {statusCounts[item.key] || 0}
              </Badge>
            ))
          : null}
        <Badge variant="outline" className="px-3 py-1">
          מטפלים ·{" "}
          {therapistsReady
            ? (stats?.totalTherapists ?? therapists.length)
            : "—"}
        </Badge>
        <Badge variant="outline" className="px-3 py-1">
          מוסדות · {stats?.totalOrganizations ?? organizations.length}
        </Badge>
      </div>

      <AdminActivationFunnel />

      {therapistsError ? (
        <Card className="border-none">
          <CardContent className="p-4">
            <AdminDataError
              message={therapistsError}
              onRetry={refetchTherapists}
            />
          </CardContent>
        </Card>
      ) : null}

      {statsError ? (
        <Card className="border-none">
          <CardContent className="p-4">
            <AdminDataError message={statsError} onRetry={refetchStats} />
          </CardContent>
        </Card>
      ) : null}

      <Card className="border-none" id="ai-usage">
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-600" />
              שימוש ועלות בבינה מלאכותית
            </CardTitle>
            <p className="text-xs text-slate-500 mt-1">
              עלות משוערת לפי נתוני השימוש שנרשמו
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              aria-expanded={aiUsageExpanded}
              onClick={() => setAiUsageExpanded((expanded) => !expanded)}
            >
              {aiUsageExpanded ? "הסתר פירוט" : "הצג פירוט"}
            </Button>
            {aiUsageExpanded ? (
              <Button variant="outline" size="sm" onClick={() => void refetchAIUsage()}>
                רענון
              </Button>
            ) : null}
          </div>
        </CardHeader>
        {aiUsageExpanded ? <CardContent>
          {aiUsageLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : aiUsageError ? (
            <AdminDataError message={aiUsageError} onRetry={refetchAIUsage} />
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl bg-violet-50 p-3">
                  <p className="text-xs text-violet-700">עלות משוערת</p>
                  <p className="text-xl font-bold text-violet-950 mt-1" dir="ltr">
                    ${aiUsage.totalCostUsd.toFixed(4)}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">תל״אות שנוצרו</p>
                  <p className="text-xl font-bold text-slate-900 mt-1">{aiUsage.generationCount}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">טוקני קלט</p>
                  <p className="text-xl font-bold text-slate-900 mt-1">{aiUsage.totalInputTokens.toLocaleString()}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">טוקני פלט</p>
                  <p className="text-xl font-bold text-slate-900 mt-1">{aiUsage.totalOutputTokens.toLocaleString()}</p>
                </div>
              </div>
              {aiUsage.unknownCostCount > 0 ? (
                <p className="text-xs text-amber-700 mt-3">
                  {aiUsage.unknownCostCount} קריאות משתמשות במודל ללא תמחור מוגדר ולכן אינן כלולות בסכום.
                </p>
              ) : null}
              {(Object.keys(aiUsage.byModel).length > 0 || Object.keys(aiUsage.byType).length > 0) ? (
                <div className="grid md:grid-cols-2 gap-4 mt-4">
                  <div>
                    <p className="text-xs font-bold text-slate-600 mb-2">לפי מודל</p>
                    <div className="space-y-1">
                      {Object.entries(aiUsage.byModel).map(([model, bucket]) => (
                        <div key={model} className="flex justify-between gap-3 text-xs">
                          <span className="font-mono text-slate-600" dir="ltr">{model}</span>
                          <span className="text-slate-500" dir="ltr">
                            {bucket.calls} קריאות · ${bucket.costUsd.toFixed(4)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-600 mb-2">לפי סוג יצירה</p>
                    <div className="space-y-1">
                      {Object.entries(aiUsage.byType).map(([type, bucket]) => (
                        <div key={type} className="flex justify-between gap-3 text-xs">
                          <span className="text-slate-600">{aiUsageTypeLabel(type)}</span>
                          <span className="text-slate-500" dir="ltr">
                            {bucket.calls} קריאות · ${bucket.costUsd.toFixed(4)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
              {aiUsage.byTherapist.length > 0 ? (
                <div className="mt-5">
                  <p className="text-xs font-bold text-slate-600 mb-2">עלות לפי מטפל/ת</p>
                  <div className="overflow-x-auto rounded-xl border border-slate-100">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="text-right p-2 font-semibold">מטפל/ת</th>
                          <th className="text-right p-2 font-semibold">יצירות</th>
                          <th className="text-right p-2 font-semibold">טוקנים</th>
                          <th className="text-right p-2 font-semibold">ניצול יומי</th>
                          <th className="text-right p-2 font-semibold">ניצול חודשי</th>
                          <th className="text-left p-2 font-semibold">עלות</th>
                          <th className="text-left p-2 font-semibold">תיק</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {aiUsage.byTherapist.map((therapist) => (
                          <tr key={therapist.therapistId || "unknown"}>
                            <td className="p-2 text-slate-700">
                              {therapist.therapistName || therapist.therapistEmail || "לא מזוהה"}
                            </td>
                            <td className="p-2 text-slate-500">{therapist.generationCount}</td>
                            <td className="p-2 text-slate-500" dir="ltr">
                              {therapist.totalTokens.toLocaleString()}
                            </td>
                            <td className="p-2 text-slate-600">
                              {capUsageLabel(therapist.capStatus, "daily")}
                            </td>
                            <td className="p-2 text-slate-600">
                              {capUsageLabel(therapist.capStatus, "monthly")}
                            </td>
                            <td className="p-2 text-left font-semibold text-slate-700" dir="ltr">
                              ${therapist.costUsd.toFixed(4)}
                            </td>
                            <td className="p-2 text-left">
                              {therapist.therapistId ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 gap-1 text-violet-700"
                                  onClick={() => void openTherapistFolder(therapist.therapistId!)}
                                  disabled={therapistFolderLoading === therapist.therapistId}
                                >
                                  {therapistFolderLoading === therapist.therapistId ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <FolderOpen className="w-3.5 h-3.5" />
                                  )}
                                  תיק
                                </Button>
                              ) : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
              <div className="mt-5 rounded-xl border border-slate-100 p-3">
                <label className="block space-y-1 text-xs font-semibold text-slate-700">
                  בחירת משתמש/ת לצפייה ולעדכון מכסה
                  <select
                    aria-label="בחירת משתמש/ת לעדכון מכסה"
                    className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm font-normal"
                    value={capEditorUserId}
                    onChange={(event) => void loadCapEditorUser(event.target.value)}
                    disabled={therapistsLoading || therapists.length === 0}
                  >
                    <option value="">בחירת משתמש/ת</option>
                    {therapists.map((therapist) => (
                      <option key={therapist.id} value={therapist.id}>
                        {therapist.full_name || therapist.email || "משתמש/ת"}
                        {therapist.email ? ` · ${therapist.email}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                {capEditorLoading ? (
                  <Skeleton className="mt-3 h-24 w-full" />
                ) : capEditorUser?.capStatus && capEditorUserId ? (
                  <AdminAIUsageCapEditor
                    key={capEditorUserId}
                    therapistId={capEditorUserId}
                    therapistName={
                      therapists.find((therapist) => therapist.id === capEditorUserId)?.full_name ||
                      capEditorUser.therapistName ||
                      capEditorUser.therapistEmail ||
                      "משתמש/ת"
                    }
                    capStatus={capEditorUser.capStatus}
                    overrideStorageAvailable={aiUsage.capOverrideStorageAvailable}
                    onSave={saveCapEditorUser}
                  />
                ) : capEditorUserId ? (
                  <p className="mt-3 text-xs text-slate-500">
                    אין נתוני מכסה זמינים למשתמש/ת שנבחר/ה.
                  </p>
                ) : (
                  <p className="mt-3 text-xs text-slate-500">
                    אפשר לבחור כל משתמש/ת כדי לראות את הניצול ואת המכסות האישיות.
                  </p>
                )}
              </div>
              {therapistFolder ? (
                <div className="mt-4 rounded-xl border border-violet-100 bg-violet-50/40 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-violet-950">
                        תיק שימוש בבינה מלאכותית —{" "}
                        {therapistFolder.summary.byTherapist[0]?.therapistName ||
                          therapistFolder.summary.byTherapist[0]?.therapistEmail ||
                          therapists.find((therapist) => therapist.id === therapistFolderId)?.full_name ||
                          "מטפל/ת"}
                      </p>
                      <p className="text-xs text-violet-700 mt-1">
                        כל הקריאות שנשמרו עבור המטפל/ת, כולל ניסיונות חוזרים.
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-violet-700"
                      onClick={() => {
                        setTherapistFolder(null);
                        setTherapistFolderId(null);
                      }}
                    >
                      סגירת תיק
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-4">
                    <div className="rounded-lg bg-white/80 p-2">
                      <p className="text-[11px] text-slate-500">עלות</p>
                      <p className="font-bold text-slate-900" dir="ltr">
                        ${(therapistFolder.summary.byTherapist[0]?.costUsd || 0).toFixed(4)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-white/80 p-2">
                      <p className="text-[11px] text-slate-500">יצירות תל״א</p>
                      <p className="font-bold text-slate-900">
                        {therapistFolder.summary.byTherapist[0]?.generationCount || 0}
                      </p>
                    </div>
                    <div className="rounded-lg bg-white/80 p-2">
                      <p className="text-[11px] text-slate-500">טוקנים</p>
                      <p className="font-bold text-slate-900" dir="ltr">
                        {(therapistFolder.summary.byTherapist[0]?.totalTokens || 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-lg bg-white/80 p-2">
                      <p className="text-[11px] text-slate-500">קריאות</p>
                      <p className="font-bold text-slate-900">
                        {therapistFolder.summary.byTherapist[0]?.calls || 0}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 divide-y divide-violet-100">
                    {therapistFolder.events.slice(0, 20).map((event) => (
                      <div key={event.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-semibold text-slate-700">
                            {aiUsageTypeLabel(event.task_type)}
                            {event.child?.name ? ` · ${event.child.name}` : ""}
                          </p>
                          <p className="text-slate-400">
                            {event.model} · {new Date(event.created_at).toLocaleString("he-IL")}
                            {event.attempt > 1 ? ` · ניסיון ${event.attempt}` : ""}
                          </p>
                        </div>
                        <div className="text-left shrink-0" dir="ltr">
                          <p className="font-semibold text-slate-700">
                            {event.estimated_cost_usd === null
                              ? "לא ידוע"
                              : `$${event.estimated_cost_usd.toFixed(4)}`}
                          </p>
                          <p className="text-slate-400">
                            {event.total_tokens.toLocaleString()} טוקנים
                          </p>
                        </div>
                      </div>
                    ))}
                    {therapistFolder.events.length === 0 ? (
                      <p className="py-3 text-xs text-slate-500">אין עדיין קריאות שמורות למטפל/ת.</p>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {aiUsageEvents.length > 0 ? (
                <div className="mt-4 divide-y divide-slate-100">
                  {aiUsageEvents.slice(0, 8).map((event) => (
                    <div key={event.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 truncate">
                          {aiUsageTypeLabel(event.task_type)}
                          {event.child?.name ? ` · ${event.child.name}` : ""}
                        </p>
                        <p className="text-slate-400">
                          {event.therapist?.full_name || event.therapist?.email || "מטפל/ת"}
                          {" · "}
                          {new Date(event.created_at).toLocaleString("he-IL")}
                          {event.attempt > 1 ? ` · ניסיון ${event.attempt}` : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-left" dir="ltr">
                        <p className="font-semibold text-slate-700">
                          {event.estimated_cost_usd === null ? "לא ידוע" : `$${event.estimated_cost_usd.toFixed(4)}`}
                        </p>
                        <p className="text-slate-400">{event.total_tokens.toLocaleString()} טוקנים</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-400 mt-4">
                  עדיין לא נרשמו קריאות למערכת. המדידה תתחיל ביצירה הבאה.
                </p>
              )}
            </>
          )}
        </CardContent> : null}
      </Card>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">תורי טיפול</h2>
            <p className="text-xs text-slate-500">בקשות הצטרפות, מנויים ותשלומים</p>
          </div>
          <Button
            type="button"
            variant="outline"
            aria-expanded={queuesExpanded}
            aria-controls="admin-queue-details"
            onClick={() => setQueuesExpanded((expanded) => !expanded)}
          >
            {queuesExpanded ? "הסתר תורים" : "הצג תורים"}
          </Button>
        </div>
        {queuesExpanded ? <div id="admin-queue-details" className="space-y-4">
      <Card className="border-none" id="queue-joins">
        <CardHeader>
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-primary" />
            בקשות הצטרפות
          </CardTitle>
        </CardHeader>
        <CardContent>
          {requestsLoading ? (
            <Skeleton className="h-16 w-full" />
          ) : pending.length === 0 ? (
            <p className="text-sm text-slate-400">
              אין בקשות ממתינות — הרשמות חדשות מאושרות אוטומטית.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {pending.map((request) => (
                <div
                  key={request.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {request.full_name}
                    </p>
                    <p className="break-words text-xs text-slate-500">
                      {request.email}
                      {request.phone ? ` · ${request.phone}` : ""}
                      {` · ${request.profession}`}
                      {request.institution ? ` · ${request.institution}` : ""}
                    </p>
                    {request.user_id && request.verification_status ? (
                      <Badge
                        variant="outline"
                        className={`mt-1 text-xs ${
                          request.verification_status === "verified"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : request.verification_status === "awaiting_verification"
                              ? "border-amber-200 bg-amber-50 text-amber-700"
                              : "border-slate-200 bg-slate-50 text-slate-600"
                        }`}
                      >
                        {request.verification_status === "verified"
                          ? "דוא״ל מאומת"
                          : request.verification_status === "awaiting_verification"
                            ? "ממתין לאימות דוא״ל"
                            : "סטטוס אימות לא זמין"}
                      </Badge>
                    ) : null}
                    <p className="text-xs text-slate-400 mt-1">
                      התקבלה{" "}
                      {request.created_at
                        ? formatAppDate(request.created_at)
                        : ""}
                    </p>
                    {request.notes ? (
                      <p className="break-words text-xs text-slate-400 mt-1">
                        {request.notes}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2 items-center">
                    <WhatsAppButton
                      phone={request.phone}
                      name={request.full_name}
                    />
                    <ApproveJoinRequestDialog
                      request={request}
                      organizations={organizations}
                      onSuccess={() => {
                        refetchRequests();
                        refetchTherapists();
                      }}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => setRejectId(request.id)}
                    >
                      דחייה
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {therapistsReady ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="border-none" id="queue-expired">
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-500" />
                מנויים שפג תוקפם
              </CardTitle>
            </CardHeader>
            <CardContent>
              {expired.length === 0 ? (
                <p className="text-sm text-slate-400">אין מנויים שפג תוקפם</p>
              ) : (
                <div className="space-y-1">
                  {expired.slice(0, 8).map((t) => (
                    <TherapistActionRow
                      key={t.id}
                      therapist={t}
                      onSuccess={refetchTherapists}
                      subtitle={t.profession || "ללא מקצוע"}
                      badge={subscriptionStatusLabel(t.subscription_status)}
                      badgeClass="bg-rose-50 text-rose-700"
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-none" id="queue-unpaid">
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Banknote className="w-4 h-4 text-slate-600" />
                ממתינים לתשלום
              </CardTitle>
            </CardHeader>
            <CardContent>
              {unpaid.length === 0 ? (
                <p className="text-sm text-slate-400">אין ממתינים לתשלום</p>
              ) : (
                <div className="space-y-1">
                  {unpaid.slice(0, 8).map((t) => (
                    <TherapistActionRow
                      key={t.id}
                      therapist={t}
                      onSuccess={refetchTherapists}
                      subtitle={paymentMethodLabel(t.payment_method)}
                      badge={paymentStatusLabel(t.payment_status)}
                      badgeClass="bg-slate-100 text-slate-700"
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-none" id="queue-expiring">
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-500" />
                עומדים לפוג
              </CardTitle>
            </CardHeader>
            <CardContent>
              {expiringSoon.length === 0 ? (
                <p className="text-sm text-slate-400">
                  אין מנויים שעומדים לפוג
                </p>
              ) : (
                <div className="space-y-1">
                  {expiringSoon.slice(0, 8).map((t) => (
                    <TherapistActionRow
                      key={t.id}
                      therapist={t}
                      onSuccess={refetchTherapists}
                      subtitle={`תוקף: ${t.subscription_expires_at?.slice(0, 10) || ""}`}
                      badge="עומד לפוג"
                      badgeClass="bg-amber-50 text-amber-700"
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
        </div> : null}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border-none">
          <CardHeader>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              משתמשים חדשים
            </CardTitle>
          </CardHeader>
          <CardContent>
            {therapistsLoading || (loading && newest.length === 0) ? (
              <Skeleton className="h-10 w-full" />
            ) : therapistsError ? (
              <p className="text-sm text-slate-400">
                נתוני המטפלים אינם זמינים כרגע
              </p>
            ) : newest.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {newest.map((t) => (
                  <EditUserSubscriptionDialog
                    key={t.id}
                    therapist={t}
                    onSuccess={refetchTherapists}
                  >
                    <button
                      type="button"
                      className="flex items-center justify-between py-3 cursor-pointer hover:bg-slate-50 px-2 rounded-lg transition-colors w-full text-right gap-2"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm shrink-0">
                          {t.full_name?.charAt(0) || "?"}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">
                            {t.full_name}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {t.profession || "ללא מקצוע"} ·{" "}
                            {t.organization_name || "פרטי"}
                            {t.created_at
                              ? ` · ${formatAppDate(t.created_at)}`
                              : ""}
                          </p>
                          <p className="text-xs text-slate-400">
                            מטופלים: {t.child_count}
                          </p>
                        </div>
                      </div>
                      <Badge variant="outline">
                        {subscriptionStatusLabel(t.subscription_status)}
                      </Badge>
                    </button>
                  </EditUserSubscriptionDialog>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-400">אין מטפלים חדשים</p>
            )}
          </CardContent>
        </Card>

        {statsError ? null : (
          <Card className="border-none">
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Building2 className="w-4 h-4 text-amber-600" />
                סיכום מערכת
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">מטפלים רשומים</span>
                <span className="font-bold">
                  {therapistsReady
                    ? (stats?.totalTherapists ?? therapists.length)
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">מטופלים רשומים</span>
                <span className="font-bold">
                  {stats?.totalChildren ?? "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">מוסדות</span>
                <span className="font-bold">
                  {stats?.totalOrganizations ?? organizations.length}
                </span>
              </div>
              <Button
                variant="outline"
                className="w-full mt-2"
                onClick={() => navigate("/admin/organizations")}
              >
                ניהול מוסדות
              </Button>
            </CardContent>
          </Card>
        )}
      </div>

      <ConfirmDeleteDialog
        open={!!rejectId}
        onOpenChange={(open) => {
          if (!open) setRejectId(null);
        }}
        title="דחיית בקשת הצטרפות"
        description={`לדחות את הבקשה של "${rejectTarget?.full_name || ""}"?`}
        confirmLabel="דחייה"
        busyLabel="דוחה..."
        onConfirm={rejectRequest}
      />
    </div>
  );
};

export default AdminOverview;
