/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Users,
  Calendar,
  Search,
  Database,
  Copy,
  Check,
  Clock,
  TrendingUp,
  Activity,
  FileText,
  ChevronLeft,
  Loader2,
  Lock,
  Heart,
  FileDown,
  Sparkles,
  Building2,
  ShieldCheck,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { showError, showSuccess } from '@/utils/toast';
import AddChildDialog from '@/components/AddChildDialog';
import OrganizationConnectionPanel, {
  type OrganizationConnectionStatus,
} from '@/components/OrganizationConnectionPanel';
import SessionDialog from '@/components/SessionDialog';
import MorningBriefing from '@/components/MorningBriefing';
import { useTherapist } from '@/hooks/use-therapist';
import { useChildren } from '@/hooks/use-children';
import { useRecentSessions, useTherapistSessions } from '@/hooks/use-sessions';
import { useTherapistIeps } from '@/hooks/use-ai-reports';
import { useAuth } from '@/components/AuthProvider';
import { useQueryClient } from '@tanstack/react-query';
import { isMissingDatabaseError } from '@/lib/query';
import { SQL_SETUP_SCRIPT } from '@/utils/sql-templates';
import { formatAppDate } from '@/lib/utils';
import { useSystemSettings } from '@/hooks/use-system-settings';
import { DEFAULT_FREE_CHILD_LIMIT, SETTING_KEYS } from '@/lib/admin-catalog';
import { supabase } from '@/lib/supabase';
import { startOneClickReport } from '@/lib/smartContent';
import { userFacingGenerationMessage } from '@/lib/generation-alerts';
import {
  buildTodayQueue,
  filterChildrenForDashboard,
  iepBadgeForChild,
  iepDueCount,
  IEP_BADGE_LABEL,
  latestSession,
  localDateInput,
  nextMeetingLabel,
  NOTE_STATUS_LABEL,
  unlockedSessionCount,
  type DashboardFilter,
  type NoteStatus,
} from '@/lib/therapist-work';
import type { BriefingFilter } from '@/components/MorningBriefing';
import { trackEvent } from '@/lib/analytics';
import { invokeApi } from '@/lib/apiClient';

const Dashboard = () => {
  const [searchTerm, setSearchTerm] = useState("");
  const [filter, setFilter] = useState<DashboardFilter>("all");
  const [copied, setCopied] = useState(false);
  const [lockingId, setLockingId] = useState<string | null>(null);
  const [creating, setCreating] = useState<{ childId: string; type: 'summary' | 'parent_snapshot' } | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, loading: authLoading } = useAuth();
  const dashboardTracked = useRef(false);
  const { therapist, refetch: refetchTherapist } = useTherapist();
  const { getNumeric } = useSystemSettings();
  const freeChildLimit = DEFAULT_FREE_CHILD_LIMIT;
  const [managerSummary, setManagerSummary] = useState<{
    organization?: { name?: string; type?: string; join_code?: string } | null;
    therapist_count?: number;
    child_count?: number;
  } | null>(null);
  const [managerSummaryLoading, setManagerSummaryLoading] = useState(false);
  const [managerCodeCopied, setManagerCodeCopied] = useState(false);
  const [availableOrganizations, setAvailableOrganizations] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [organizationStatus, setOrganizationStatus] = useState<OrganizationConnectionStatus>(
    therapist?.organizationId ? "connected" : "loading",
  );

  const { data: children = [], isLoading: childrenLoading, error: childrenError } = useChildren();
  const { data: recentSessions = [] } = useRecentSessions(5);
  const { data: allSessions = [] } = useTherapistSessions();
  const { data: iepReports = [] } = useTherapistIeps();

  const loading = authLoading || childrenLoading;
  const isDatabaseMissing = isMissingDatabaseError(childrenError);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate('/auth');
      return;
    }
    if (!dashboardTracked.current) {
      dashboardTracked.current = true;
      trackEvent("dashboard_reached", { destination: "dashboard" });
    }
  }, [authLoading, user, navigate]);

  useEffect(() => {
    if (childrenError && !isMissingDatabaseError(childrenError)) {
      showError(`שגיאה בטעינת מטופלים: ${(childrenError as Error).message}`);
    }
  }, [childrenError]);

  useEffect(() => {
    if (!therapist) return;
    let active = true;
    invokeApi("organization-context", {}).then(({ data, error }) => {
      if (!active) return;
      if (!error) {
        setAvailableOrganizations(
          Array.isArray(data?.organizations)
            ? data.organizations.map((organization: { id: string; name: string }) => ({
                id: organization.id,
                name: organization.name,
              }))
            : [],
        );
      }
      if (!error && data?.organization && therapist.organizationRole === "manager") {
        setManagerSummary({
          organization: data.organization,
          therapist_count: data.manager_summary?.therapist_count,
          child_count: data.manager_summary?.child_count,
        });
      }
      if (therapist.organizationRole === "manager") setManagerSummaryLoading(false);
    });
    return () => {
      active = false;
    };
  }, [therapist?.id, therapist?.organizationId, therapist?.organizationRole]);

  const refreshAfterSession = () => {
    queryClient.invalidateQueries({ queryKey: ["sessions"] });
    queryClient.invalidateQueries({ queryKey: ["reports"] });
  };

  const handleOrganizationChange = async () => {
    await Promise.all([
      refetchTherapist(),
      queryClient.invalidateQueries({ queryKey: ["children"] }),
      queryClient.invalidateQueries({ queryKey: ["sessions"] }),
      queryClient.invalidateQueries({ queryKey: ["reports"] }),
      queryClient.invalidateQueries({ queryKey: ["iep"] }),
    ]);
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(SQL_SETUP_SCRIPT);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    showSuccess("הקוד הועתק! הדבק אותו ב-SQL Editor ב-Supabase");
  };

  const todayQueue = useMemo(
    () => buildTodayQueue(children, allSessions),
    [children, allSessions],
  );
  const unlockedCount = useMemo(() => unlockedSessionCount(allSessions), [allSessions]);
  const pendingIepCount = useMemo(
    () => iepDueCount(children, iepReports),
    [children, iepReports],
  );
  const filteredChildren = useMemo(
    () => filterChildrenForDashboard(children, allSessions, iepReports, filter, searchTerm),
    [children, allSessions, iepReports, filter, searchTerm],
  );

  const handleBriefingFilter = (next: BriefingFilter) => {
    if (next === "today") {
      setFilter("all");
      document.getElementById("today-queue")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    setFilter(next);
    document.getElementById("patient-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const roleLabel = therapist?.isAdmin
    ? "מנהל/ת מערכת"
    : therapist?.organizationRole === "manager"
      ? "מנהל/ת ארגון"
      : "מטפל/ת";
  const focusOrganizationJoinCode = () => {
    const panel = document.getElementById("organization-connection");
    panel?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    document.getElementById("organization-join-code")?.focus();
  };
  const organizationAction =
    therapist?.isAdmin
      ? {
          label: "ניהול ארגונים",
          onClick: () => navigate("/admin/organizations"),
          variant: "outline" as const,
        }
      : organizationStatus === "unconnected"
        ? {
            label: "הצטרפות לארגון",
            onClick: focusOrganizationJoinCode,
            variant: "default" as const,
          }
        : organizationStatus === "pending"
          ? {
              label: "בקשת ההצטרפות בבדיקה",
              onClick: () => document.getElementById("organization-connection")?.scrollIntoView?.({ behavior: "smooth", block: "start" }),
              variant: "outline" as const,
            }
        : organizationStatus === "loading"
          ? {
              label: "טוען מצב ארגון",
              onClick: () => undefined,
              variant: "outline" as const,
              disabled: true,
            }
          : organizationStatus === "error"
            ? {
                label: "לא ניתן לאמת את מצב הארגון",
                onClick: () => undefined,
                variant: "outline" as const,
                disabled: true,
              }
          : {
              label: "פתיחת מרחב הארגון",
              onClick: () => { window.location.href = "/stepup-school-clinic/"; },
              variant: "outline" as const,
            };

  const lockSession = async (sessionId: string) => {
    setLockingId(sessionId);
    const { error } = await supabase.from("sessions").update({ is_locked: true }).eq("id", sessionId).eq("is_locked", false);
    if (error) showError("שגיאה בנעילת המפגש");
    else {
      showSuccess("המפגש ננעל");
      refreshAfterSession();
    }
    setLockingId(null);
  };

  const startReport = async (childId: string, type: "summary" | "parent_snapshot") => {
    if (creating) return;
    setCreating({ childId, type });
    try {
      const { error } = await startOneClickReport({
        type,
        childId,
        profession: therapist?.profession,
      });
      if (error) throw error;
      showSuccess(
        type === "parent_snapshot"
          ? "העדכון להורים רץ ברקע — אפשר להמשיך לעבוד."
          : "סיכום הטיפול רץ ברקע ויישמר כקובץ Word להורדה.",
      );
      navigate(`/child/${childId}?report=1`);
    } catch (err: any) {
      showError(userFacingGenerationMessage(err?.message, "שגיאה ביצירת המסמך"));
    } finally {
      setCreating(null);
    }
  };

  if (isDatabaseMissing) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans" dir="rtl">
        <Card className="max-w-2xl w-full border-none shadow-2xl overflow-hidden">
          <div className="bg-primary p-6 text-white flex items-center gap-4">
            <Database className="w-10 h-10" />
            <div>
              <h2 className="text-2xl font-bold">נדרשת הגדרת מסד נתונים</h2>
              <p className="opacity-80">הטבלאות הדרושות לא נמצאו ב-Supabase שלך.</p>
            </div>
          </div>
          <CardContent className="p-8 space-y-6">
            <div className="space-y-4">
              <p className="text-slate-600">כדי שהאפליקציה תעבוד, עליך להריץ את קוד ה-SQL הבא בלוח הבקרה של Supabase (תחת <b>SQL Editor</b>):</p>
              <div className="relative group">
                <pre className="bg-slate-900 text-slate-300 p-6 rounded-2xl text-xs overflow-x-auto max-h-[300px] font-mono leading-relaxed">
                  {SQL_SETUP_SCRIPT}
                </pre>
                <Button
                  size="sm"
                  className="absolute top-4 left-4 gap-2"
                  onClick={handleCopySql}
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copied ? "הועתק" : "העתק קוד"}
                </Button>
              </div>
            </div>
            <Button className="w-full h-12 text-lg" onClick={() => window.location.reload()}>
              סיימתי, רענן את הדף
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (therapist?.organizationRole === "manager") {
    const organizationName =
      managerSummary?.organization?.name || therapist.institution || "הארגון שלך";
    const organizationType = managerSummary?.organization?.type === "school"
      ? "בית ספר"
      : managerSummary?.organization?.type === "clinic"
        ? "ארגון"
        : "ארגון";
    const organizationJoinCode = managerSummary?.organization?.join_code || "";
    const copyManagerCode = async () => {
      if (!organizationJoinCode) return;
      try {
        await navigator.clipboard.writeText(organizationJoinCode);
        setManagerCodeCopied(true);
        showSuccess("קוד הזימון הועתק");
        window.setTimeout(() => setManagerCodeCopied(false), 2000);
      } catch {
        showError("לא ניתן להעתיק את קוד הזימון כרגע");
      }
    };

    return (
      <div className="min-h-[60vh] flex items-center justify-center py-8" dir="rtl">
        <div className="w-full max-w-3xl space-y-4">
          <Card className="border-none shadow-sm bg-white overflow-hidden">
            <CardContent className="p-6 md:p-8">
              <div className="flex flex-col items-center text-center gap-5">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <Building2 className="w-8 h-8" />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-semibold text-slate-500">מרחב ניהול ארגון</p>
                <h1 className="text-2xl md:text-3xl font-bold text-slate-900">
                  שלום, {therapist.getFirstName() || "מנהל/ת הארגון"}
                </h1>
                <p className="text-slate-500">
                  מכאן מנהלים את הארגון, הצוות והאישורים. ניהול טיפולים ומטופלים נמצא במרחב הארגון.
                </p>
              </div>
              <Button
                type="button"
                className="w-full sm:w-auto h-11 gap-2"
                onClick={() => { window.location.href = "/stepup-school-clinic/"; }}
                data-testid="button-open-organization-workspace"
              >
                פתיחת מרחב הארגון
                <ChevronLeft className="w-4 h-4" />
              </Button>
               <Button
                 type="button"
                 variant="outline"
                 className="w-full sm:w-auto h-11 gap-2 border-primary/20 text-primary"
                 onClick={focusOrganizationJoinCode}
                 data-testid="button-organization-join"
               >
                 <Building2 className="w-4 h-4" />
                 חיבור לארגון
               </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm bg-white overflow-hidden">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg text-right">תקציר הארגון</CardTitle>
              <p className="text-sm text-slate-500 text-right">{organizationType} · {organizationName}</p>
            </CardHeader>
            <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                <p className="text-xs text-slate-500">מטפלים</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {managerSummaryLoading ? "…" : managerSummary?.therapist_count ?? "—"}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                <p className="text-xs text-slate-500">ילדים</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {managerSummaryLoading ? "…" : managerSummary?.child_count ?? "—"}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                <p className="text-xs text-slate-500">קוד זימון</p>
                <div className="flex items-center gap-2 mt-1">
                  <p className="text-base font-bold font-mono text-slate-900" dir="ltr">
                    {managerSummaryLoading ? "…" : organizationJoinCode || "—"}
                  </p>
                  {organizationJoinCode && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={copyManagerCode}
                      aria-label="העתקת קוד זימון"
                    >
                      {managerCodeCopied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    </Button>
                  )}
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-3">
                <p className="text-xs text-emerald-700">סטטוס</p>
                <p className="text-base font-bold text-emerald-800 mt-1">פעיל</p>
              </div>
            </CardContent>
          </Card>

           <div id="organization-connection" className="scroll-mt-4">
             <OrganizationConnectionPanel
               therapist={therapist}
               onStatusChange={setOrganizationStatus}
             />
           </div>
        </div>
      </div>
    );
  }

  const limit = therapist?.getLimit(freeChildLimit) || freeChildLimit;
  const isLimitReached = children.length >= limit;
  const isFreeLimitReached =
    therapist?.subscriptionStatus === "free" && isLimitReached;
  const weeklySessionsCount = children.reduce((acc, c) => acc + (c.schedule?.length || 0), 0);

  const statusClass = (status: NoteStatus) =>
    status === "locked"
      ? "bg-emerald-50 text-emerald-700"
      : status === "draft"
        ? "bg-amber-50 text-amber-800"
        : "bg-slate-100 text-slate-600";

  const iepClass = (badge: ReturnType<typeof iepBadgeForChild>) =>
    badge === "current"
      ? "bg-emerald-50 text-emerald-700"
      : badge === "due"
        ? "bg-amber-50 text-amber-800"
        : "bg-rose-50 text-rose-700";

  const filterChips: { id: DashboardFilter; label: string }[] = [
    { id: "all", label: "הכל" },
    { id: "unlocked", label: "תיעודים פתוחים" },
    { id: "no_iep", label: 'אין תל"א' },
  ];

  return (
      <div className="min-w-0 space-y-6">
        <header className="flex min-w-0 flex-col md:flex-row md:items-center justify-between gap-2 md:gap-3">
          <div className="min-w-0">
            <h1 className="break-words text-2xl md:text-3xl font-bold text-slate-900">שלום, {therapist?.getFirstName() || "מטפל/ת"}</h1>
            <p className="text-sm md:text-base text-slate-500">לוח העבודה היומי שלך.</p>
          </div>
          <div className="flex w-full flex-col items-stretch gap-1 sm:w-auto sm:items-end">
            <AddChildDialog
              organizationId={therapist?.organizationId}
              organizations={availableOrganizations}
              onSuccess={() => queryClient.invalidateQueries({ queryKey: ["children"] })}
              disabled={isLimitReached}
            />
             <Button
               type="button"
               variant="outline"
               size="sm"
               className="h-9 w-full gap-2 border-primary/20 text-primary sm:w-auto"
               onClick={focusOrganizationJoinCode}
               aria-controls="organization-connection"
               data-testid="button-organization-join"
             >
               <Building2 className="h-4 w-4" />
               חיבור לארגון
             </Button>
            <Button variant="ghost" size="sm" className="h-8 text-xs text-primary" onClick={() => navigate("/privacy")}>
              מרכז הפרטיות
            </Button>
            {isFreeLimitReached ? (
              <p className="text-xs text-amber-700">
                החשבון החינמי כולל עד {freeChildLimit} מטופלים פעילים.
              </p>
            ) : null}
          </div>
        </header>

        <Card className="border-none shadow-sm bg-white overflow-hidden" dir="rtl" data-testid="card-role-summary">
          <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                {therapist?.isAdmin ? <ShieldCheck className="h-5 w-5" /> : <Building2 className="h-5 w-5" />}
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500">החשבון שלך</p>
                <p className="text-base font-bold text-slate-900">{roleLabel}</p>
                <p className="text-sm text-slate-500">
                  {therapist?.isAdmin
                    ? "גישה לניהול המערכת ולכל הארגונים"
                    : therapist?.organizationId || organizationStatus === "connected"
                      ? `מחובר/ת לארגון${therapist?.institution ? ` · ${therapist.institution}` : ""}`
                      : "עדיין לא מחובר/ת לארגון"}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant={organizationAction.variant}
              className={`gap-2 ${organizationStatus === "unconnected" ? "h-11 w-full sm:w-auto px-6 text-base font-bold shadow-sm" : ""}`}
              onClick={organizationAction.onClick}
              disabled={organizationAction.disabled}
              aria-controls={organizationStatus === "unconnected" ? "organization-connection" : undefined}
              data-testid="button-organization-action"
            >
              {organizationAction.label}
              <ChevronLeft className="h-4 w-4" />
            </Button>
          </CardContent>
        </Card>

        <div id="organization-connection" className="scroll-mt-4">
          <OrganizationConnectionPanel
            therapist={therapist}
            onStatusChange={setOrganizationStatus}
            onOrganizationChange={() => void handleOrganizationChange()}
          />
        </div>

        <div className="grid grid-cols-2 gap-3 md:gap-4">
          <Card className="min-w-0 border-none shadow-sm bg-white">
            <CardContent className="flex items-center gap-2 p-3 sm:gap-3 sm:p-4">
              <div className="w-9 h-9 md:w-10 md:h-10 bg-purple-50 rounded-xl flex items-center justify-center text-purple-600 shrink-0">
                <Calendar className="w-4 h-4 md:w-5 md:h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] md:text-xs text-slate-500 truncate">מפגשים השבוע</p>
                <p className="text-xl md:text-2xl font-bold text-slate-900">{weeklySessionsCount}</p>
              </div>
            </CardContent>
          </Card>
          <Card className="min-w-0 border-none shadow-sm bg-white">
            <CardContent className="flex items-center gap-2 p-3 sm:gap-3 sm:p-4">
              <div className="w-9 h-9 md:w-10 md:h-10 bg-green-50 rounded-xl flex items-center justify-center text-green-600 shrink-0">
                <TrendingUp className="w-4 h-4 md:w-5 md:h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] md:text-xs text-slate-500 truncate">מפגשים היום</p>
                <p className="text-xl md:text-2xl font-bold text-slate-900">{todayQueue.length}</p>
              </div>
            </CardContent>
          </Card>
        </div>

        <MorningBriefing
          therapistName={therapist?.name}
          todayPatients={todayQueue.map((item) => item.childName)}
          unlockedSessionsCount={unlockedCount}
          pendingIepReviewsCount={pendingIepCount}
          activeFilter={filter === "all" ? undefined : filter}
          onFilter={handleBriefingFilter}
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-6">
            <section id="today-queue" className="space-y-3 scroll-mt-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                  <Clock className="text-primary w-4 h-4 md:w-5 md:h-5" />
                  <span className="text-base md:text-xl">הלו"ז שלי להיום</span>
                </h2>
                <Button variant="ghost" size="sm" onClick={() => navigate('/calendar')} className="text-primary text-[10px] md:text-xs gap-1 h-8 md:h-9 px-2 md:px-3">
                  ללוח המלא <ChevronLeft className="w-3 h-3" />
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-3">
                {todayQueue.length > 0 ? (
                  todayQueue.map((item) => {
                    return (
                      <Card key={item.childId} className="border-none shadow-sm bg-white">
                        <CardContent className="p-3 md:p-4 space-y-2">
                          <div className="flex items-start justify-between gap-3">
                            <button
                              type="button"
                              className="flex items-center gap-3 min-w-0 text-right"
                              onClick={() => navigate(`/child/${item.childId}`)}
                            >
                              <div className="w-12 h-12 bg-primary/5 rounded-xl flex items-center justify-center text-primary font-bold shrink-0">
                                {item.time || "—"}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-800 truncate">{item.childName}</p>
                                <p className="text-[11px] text-slate-400">
                                  {item.lastSession
                                    ? `מפגש אחרון: ${formatAppDate(item.lastSession.date)}`
                                    : "אין תיעוד קודם"}
                                </p>
                              </div>
                            </button>
                            <span className={`text-[10px] font-bold px-2 py-1 rounded-full shrink-0 ${statusClass(item.noteStatus)}`}>
                              {NOTE_STATUS_LABEL[item.noteStatus]}
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {item.noteStatus === "draft" && item.todaySession ? (
                              <SessionDialog
                                childId={item.childId}
                                childName={item.childName}
                                profession={therapist?.profession}
                                session={item.todaySession}
                                defaultDate={localDateInput()}
                                defaultTime={item.time}
                                onSuccess={refreshAfterSession}
                                trigger={<Button size="sm" className="h-9 rounded-xl text-xs">המשך טיוטה</Button>}
                              />
                            ) : item.noteStatus !== "locked" ? (
                              <SessionDialog
                                childId={item.childId}
                                childName={item.childName}
                                profession={therapist?.profession}
                                defaultDate={localDateInput()}
                                defaultTime={item.time}
                                onSuccess={refreshAfterSession}
                                trigger={<Button size="sm" className="h-9 rounded-xl text-xs">תיעוד מפגש</Button>}
                              />
                            ) : (
                              <Button size="sm" variant="outline" className="h-9 rounded-xl text-xs" onClick={() => navigate(`/child/${item.childId}`)}>
                                תיק מטופל
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-9 rounded-xl text-xs gap-1 border-primary/20 text-primary"
                              onClick={() => navigate(`/child/${item.childId}`)}
                            >
                              <Sparkles className="w-3 h-3" /> הכנה למפגש
                            </Button>
                            {item.todaySession && !item.todaySession.is_locked && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-9 rounded-xl text-xs gap-1"
                                disabled={lockingId === item.todaySession.id}
                                onClick={() => lockSession(item.todaySession!.id)}
                              >
                                {lockingId === item.todaySession.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Lock className="w-3 h-3" />}
                                נעילה
                              </Button>
                            )}
                          </div>

                          {item.todaySession && (item.isLastOfDay || item.noteStatus !== "missing") && (
                            <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-9 rounded-xl text-xs gap-1 border-pink-200 text-pink-700"
                                disabled={creating?.childId === item.childId}
                                onClick={() => startReport(item.childId, "parent_snapshot")}
                              >
                                {creating?.childId === item.childId && creating.type === "parent_snapshot"
                                  ? <Loader2 className="w-3 h-3 animate-spin" />
                                  : <Heart className="w-3 h-3" />}
                                עדכון להורים
                              </Button>
                              {item.isLastOfDay && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-9 rounded-xl text-xs gap-1"
                                  disabled={creating?.childId === item.childId}
                                  onClick={() => startReport(item.childId, "summary")}
                                >
                                  {creating?.childId === item.childId && creating.type === "summary"
                                    ? <Loader2 className="w-3 h-3 animate-spin" />
                                    : <FileDown className="w-3 h-3" />}
                                  סיכום טיפול
                                </Button>
                              )}
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })
                ) : (
                  <Card className="border-none shadow-sm bg-slate-50 border border-dashed border-slate-200">
                    <CardContent className="p-8 flex flex-col items-center justify-center gap-3 text-center">
                      <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center text-slate-300 shadow-sm">
                        <Clock className="w-6 h-6" />
                      </div>
                      <p className="text-slate-400 text-sm">
                        אין מפגשים מתוזמנים להיום.<br/>תיעוד מפגש מהרשימה עדיין יופיע כאן.
                      </p>
                    </CardContent>
                  </Card>
                )}
              </div>
            </section>

            <section id="patient-list" className="space-y-3 scroll-mt-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                  <Users className="text-primary w-4 h-4 md:w-5 md:h-5" />
                  <span className="text-base md:text-xl">רשימת מטופלים</span>
                </h2>
                <div className="relative w-full sm:w-64">
                  <Search className="absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    placeholder="חיפוש לפי שם..."
                    className="w-full pr-9 h-9 bg-white border border-slate-200 rounded-xl px-4 text-xs focus:ring-2 focus:ring-primary/20 outline-none"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {filterChips.map((chip) => (
                  <Button
                    key={chip.id}
                    size="sm"
                    variant={filter === chip.id ? "default" : "outline"}
                    className="h-8 rounded-full text-[11px]"
                    onClick={() => setFilter(chip.id)}
                  >
                    {chip.label}
                  </Button>
                ))}
                {filter === "iep_due" && (
                  <Button size="sm" variant="default" className="h-8 rounded-full text-[11px]" onClick={() => setFilter("all")}>
                    תל"א לבדיקה
                  </Button>
                )}
              </div>

              {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                  {[1, 2, 3, 4].map((i) => (
                    <Card key={i} className="border-none shadow-sm">
                      <CardHeader className="pb-2 p-4 md:p-6">
                        <div className="flex justify-between items-start gap-2">
                          <div className="w-10 h-10 md:w-12 md:h-12 bg-slate-100 rounded-3xl animate-pulse" />
                          <div className="w-16 h-6 bg-slate-100 rounded-full animate-pulse" />
                        </div>
                        <div className="h-6 w-32 bg-slate-100 rounded animate-pulse mt-3 md:mt-4" />
                        <div className="h-3 w-48 bg-slate-100 rounded animate-pulse mt-2" />
                      </CardHeader>
                      <CardContent className="p-4 md:p-6 pt-0">
                        <div className="flex gap-2">
                          <div className="flex-1 h-9 md:h-10 bg-slate-100 rounded-xl animate-pulse" />
                          <div className="flex-1 h-9 md:h-10 bg-slate-100 rounded-xl animate-pulse" />
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : childrenError && !isMissingDatabaseError(childrenError) ? (
                <div className="col-span-full text-center py-12 md:py-20 bg-white rounded-3xl border-2 border-dashed border-red-200">
                  <p className="text-sm md:text-base text-red-500 font-bold px-4 mb-2">
                    שגיאה בטעינת נתונים
                  </p>
                  <p className="text-xs text-red-400 px-4 mb-4">
                    לא הצלחנו לטעון את רשימת המטופלים.
                  </p>
                  <Button variant="outline" size="sm" onClick={() => queryClient.invalidateQueries({ queryKey: ["children"] })}>
                    נסה שוב
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 md:gap-6">
                  {filteredChildren.length > 0 ? (
                    filteredChildren.map((child) => {
                      const last = latestSession(allSessions, child.id);
                      const iepBadge = iepBadgeForChild(iepReports, child.id);
                      const nextMeeting = nextMeetingLabel(child.schedule);
                      const lastStatus: NoteStatus | null = last
                        ? last.is_locked ? "locked" : "draft"
                        : null;
                      return (
                         <Card key={child.id} className="min-w-0 border-none shadow-md hover:shadow-lg transition-shadow">
                          <CardHeader className="pb-2 p-3 md:p-4 cursor-pointer" onClick={() => navigate(`/child/${child.id}`)}>
                            <div className="flex justify-between items-start gap-2">
                              <div className="w-10 h-10 md:w-12 md:h-12 bg-slate-100 rounded-3xl flex items-center justify-center shrink-0">
                                <Users className="text-slate-400 w-5 h-5 md:w-6 md:h-6" />
                              </div>
                              <span className={`text-[10px] font-bold px-2 py-1 rounded-full ${iepClass(iepBadge)}`}>
                                {IEP_BADGE_LABEL[iepBadge]}
                              </span>
                            </div>
                             <CardTitle className="mt-2 break-words text-lg md:mt-3 md:text-xl">{child.name}</CardTitle>
                             <p className="mt-1 break-words text-[11px] text-slate-500">
                              {nextMeeting ? `המפגש הבא: ${nextMeeting}` : "אין לוח שבועי"}
                              {" · "}
                              {last
                                ? `תיעוד אחרון ${formatAppDate(last.date)}${lastStatus ? ` (${NOTE_STATUS_LABEL[lastStatus]})` : ""}`
                                : "אין תיעוד"}
                            </p>
                          </CardHeader>
                          <CardContent className="p-3 md:p-4 pt-0">
                             <div className="flex min-w-0 gap-2">
                               <Button variant="outline" size="sm" className="min-w-0 flex-1 whitespace-normal px-2 text-center text-[10px] leading-tight md:text-xs h-9 md:h-10" onClick={() => navigate(`/child/${child.id}`)}>תיק מטופל</Button>
                              {iepBadge === "none" || iepBadge === "due" ? (
                                <Button
                                  size="sm"
                                   className="min-w-0 flex-1 whitespace-normal px-2 text-center text-[10px] leading-tight md:text-xs h-9 md:h-10"
                                  onClick={() => navigate(`/child/${child.id}?report=1`)}
                                >
                                  {iepBadge === "none" ? 'השלם תל"א' : 'עדכן תל"א'}
                                </Button>
                              ) : (
                                <SessionDialog
                                  childId={child.id}
                                  childName={child.name}
                                  profession={therapist?.profession}
                                  defaultDate={localDateInput()}
                                  onSuccess={refreshAfterSession}
                                   trigger={<Button size="sm" className="min-w-0 flex-1 whitespace-normal px-2 text-center text-[10px] leading-tight md:text-xs h-9 md:h-10">מפגש</Button>}
                                />
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })
                  ) : (
                    <div className="col-span-full text-center py-12 md:py-20 bg-white rounded-3xl border-2 border-dashed border-slate-200 flex flex-col items-center justify-center gap-3">
                      <div className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-300">
                        <Users className="w-6 h-6" />
                      </div>
                      <p className="text-sm md:text-base text-slate-400 px-4">
                        {searchTerm || filter !== "all"
                          ? "אין מטופלים שתואמים לסינון."
                          : "לא נמצאו מטופלים. הוסף את המטופל הראשון שלך!"}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          <div className="space-y-6">
            <Card className="border-none shadow-sm bg-white">
              <CardHeader className="pb-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Activity className="text-primary w-5 h-5" />
                  פעילות אחרונה
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-slate-100">
                  {recentSessions.length > 0 ? (
                    recentSessions.map((session) => (
                      <div
                        key={session.id}
                        className="p-3 hover:bg-slate-50 transition-colors cursor-pointer"
                        onClick={() => navigate(`/child/${session.child_id}`)}
                      >
                        <div className="flex justify-between items-start mb-1">
                          <p className="text-sm font-bold text-slate-800">{session.children?.name}</p>
                          <span className="text-[10px] text-slate-400">{formatAppDate(session.date)}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                          {session.observations?.replace(/\*\*/g, '').split('\n')[0]}
                        </p>
                      </div>
                    ))
                  ) : (
                    <div className="p-8 text-center text-slate-400 text-xs italic">
                      אין פעילות אחרונה לתצוגה
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="border-none shadow-sm bg-slate-900 text-white overflow-hidden relative">
              <div className="absolute top-0 right-0 w-32 h-32 bg-primary/20 rounded-full -mr-16 -mt-16 blur-2xl" />
              <CardContent className="p-4 space-y-3 relative z-10">
                <div className="flex items-center gap-2 text-primary font-bold text-sm">
                  <FileText className="w-4 h-4" />
                  משאבים מהירים
                </div>
                <h3 className="text-lg font-bold leading-tight">צריך עזרה בבניית תל"א?</h3>
                <p className="text-slate-400 text-xs">הכנו עבורך מדריכים מקצועיים וטפסים מוכנים להורדה.</p>
                <Button variant="secondary" className="w-full rounded-xl h-10 text-xs" onClick={() => navigate('/helpers')}>
                  למרכז המשאבים
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
  );
};

export default Dashboard;
