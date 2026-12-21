/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Users,
  Search,
  Database,
  Copy,
  Check,
  Clock,
  Activity,
  ChevronLeft,
  CalendarDays,
  ChevronDown,
  Loader2,
  Lock,
  Heart,
  FileDown,
  Sparkles,
  Building2,
  Zap,
  UserRoundPlus,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { showError, showSuccess } from '@/utils/toast';
import AddChildDialog from '@/components/AddChildDialog';
import TherapistContactReminder from '@/components/TherapistContactReminder';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import DashboardQuickActions from '@/components/DashboardQuickActions';
import SessionDialog from '@/components/SessionDialog';
import QuickSessionLog from '@/components/QuickSessionLog';
import PrivateWorkspaceHeader from '@/components/PrivateWorkspaceHeader';
import PwaInstallBanner from '@/components/PwaInstallBanner';
import MorningBriefing from '@/components/MorningBriefing';
import PrivateDashboardSectionCards, {
  type PrivateDashboardSection,
} from '@/components/PrivateDashboardSectionCards';
import PrivateDashboardQuickSummary from '@/components/PrivateDashboardQuickSummary';
import { useTherapist } from '@/hooks/use-therapist';
import { useChildren } from '@/hooks/use-children';
import { useRecentSessions, useTherapistSessions } from '@/hooks/use-sessions';
import { countDocumentedSessions } from "@/lib/session-loop";
import { useCalendarEvents } from '@/hooks/use-calendar-events';
import { invalidateCalendarQueries } from "@/lib/calendar-query-cache";
import { useTherapistIeps } from '@/hooks/use-ai-reports';
import { useAuth } from '@/components/AuthProvider';
import { isMissingDatabaseError } from '@/lib/query';
import { SQL_SETUP_SCRIPT } from '@/utils/sql-templates';
import { formatAppDate } from '@/lib/utils';
import { useSystemSettings } from '@/hooks/use-system-settings';
import { DEFAULT_FREE_CHILD_LIMIT, SETTING_KEYS } from '@/lib/admin-catalog';
import { supabase } from '@/lib/supabase';
import { startOneClickReport } from '@/lib/smartContent';
import {
  userFacingGenerationMessage,
  BACKGROUND_GENERATION_MESSAGE,
} from '@/lib/generation-alerts';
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
import { scopeToPrivateChildren } from '@/lib/private-scope';
import { buildUnknownMetricReviewEntries } from '@/lib/unknown-metric-review';
import UnknownMetricReviewList from '@/components/UnknownMetricReviewList';
import {
  trackActivationStepCompleted,
  trackActivationTimeToFirstSession,
  trackEvent,
} from '@/lib/analytics';
import { invokeApi } from '@/lib/apiClient';
import { normalizeAgreedGoals } from '@/lib/agreed-goals';
import {
  getGettingStartedSteps,
  getMinutesToFirstSession,
} from '@/lib/getting-started';

const Dashboard = () => {
  const [searchTerm, setSearchTerm] = useState("");
  const [filter, setFilter] = useState<DashboardFilter>("all");
  const [copied, setCopied] = useState(false);
  const [lockingId, setLockingId] = useState<string | null>(null);
  const [creating, setCreating] = useState<{ childId: string; type: 'summary' | 'parent_snapshot' } | null>(null);
  const [quickLogOpen, setQuickLogOpen] = useState(false);
  const [quickLogChildPickerOpen, setQuickLogChildPickerOpen] = useState(false);
  const [quickLogChild, setQuickLogChild] = useState<{ id: string; name: string } | null>(null);
  const [activeSection, setActiveSection] = useState<PrivateDashboardSection | null>(null);
  const pendingSectionNavigation = useRef<PrivateDashboardSection | null | undefined>(undefined);
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const invalidateChildrenForCalendar = () => {
    void queryClient.invalidateQueries({ queryKey: ["children"] });
    invalidateCalendarQueries(queryClient, { includeChildren: true });
  };
  const { user, loading: authLoading } = useAuth();
  const dashboardTracked = useRef(false);
  const activationTracked = useRef(new Set<string>());
  const { therapist, refetch: refetchTherapist } = useTherapist();
  const { getNumeric } = useSystemSettings();
  const freeChildLimit = getNumeric(
    SETTING_KEYS.freeChildLimit,
    DEFAULT_FREE_CHILD_LIMIT,
  );
  const [managerSummary, setManagerSummary] = useState<{
    organization?: { name?: string; type?: string; join_code?: string } | null;
    therapist_count?: number;
    child_count?: number;
  } | null>(null);
  const [managerSummaryLoading, setManagerSummaryLoading] = useState(false);
  const [managerCodeCopied, setManagerCodeCopied] = useState(false);
  const {
    data: children = [],
    isLoading: childrenLoading,
    isFetching: childrenRefreshing,
    error: childrenError,
    refetch: refetchChildren,
  } = useChildren();
  const { data: rawRecentSessions = [], isLoading: recentLoading } = useRecentSessions(5);
  const {
    data: rawAllSessions = [],
    isLoading: sessionsLoading,
    error: sessionsError,
  } = useTherapistSessions();
  const {
    data: activationCalendarEvents = [],
    isLoading: activationCalendarLoading,
  } = useCalendarEvents(undefined, undefined, therapist?.organizationId || "");
  const { data: rawIepReports = [], isLoading: iepLoading } = useTherapistIeps();
  // Private-only isolation: useChildren already excludes organization rows, but
  // session/report hooks do not. Scope them to the loaded private child IDs.
  const privateChildIds = useMemo(() => new Set(children.map((c) => c.id)), [children]);
  const allSessions = useMemo(
    () => scopeToPrivateChildren(rawAllSessions as any[], privateChildIds),
    [rawAllSessions, privateChildIds],
  );
  const recentSessions = useMemo(
    () => scopeToPrivateChildren(rawRecentSessions as any[], privateChildIds),
    [rawRecentSessions, privateChildIds],
  );
  const unknownMetricEntries = useMemo(
    () => buildUnknownMetricReviewEntries(allSessions, children),
    [allSessions, children],
  );
  const documentedSessionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const child of children) {
      counts.set(
        child.id,
        countDocumentedSessions(allSessions.filter((session) => session.child_id === child.id)),
      );
    }
    return counts;
  }, [children, allSessions]);
  const sessionCountLoading = sessionsLoading;
  const iepReports = useMemo(
    () => scopeToPrivateChildren(rawIepReports, privateChildIds),
    [rawIepReports, privateChildIds],
  );
  const activityLoading = sessionsLoading || iepLoading || recentLoading;
  const activationSteps = useMemo(
    () => getGettingStartedSteps(children, allSessions, activationCalendarEvents),
    [children, allSessions, activationCalendarEvents],
  );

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
    if (
      authLoading ||
      !user ||
      childrenLoading ||
      sessionsLoading ||
      activationCalendarLoading
    ) return;

    const trackOnce = (key: string, fire: () => void) => {
      if (activationTracked.current.has(key)) return;
      try {
        if (window.sessionStorage.getItem(key)) {
          activationTracked.current.add(key);
          return;
        }
      } catch {
        // Session storage is optional; the in-memory set still deduplicates renders.
      }
      activationTracked.current.add(key);
      fire();
      try {
        window.sessionStorage.setItem(key, "1");
      } catch {
        // Analytics must not affect the user's work if storage is unavailable.
      }
    };

    activationSteps.forEach((step, index) => {
      if (!step.complete) return;
      trackOnce(
        `stepup:activation:v1:step:${step.id}`,
        () => trackActivationStepCompleted(step.id, index + 1),
      );
    });

    const firstSessionCreatedAt = allSessions
      .map((session) => session.created_at)
      .filter((value): value is string =>
        typeof value === "string" && Number.isFinite(new Date(value).getTime()),
      )
      .sort((left, right) => new Date(left).getTime() - new Date(right).getTime())[0];
    const elapsedMinutes = getMinutesToFirstSession(
      user.created_at,
      firstSessionCreatedAt,
    );
    if (elapsedMinutes !== null) {
      trackOnce(
        "stepup:activation:v1:first-session-time",
        () => trackActivationTimeToFirstSession(elapsedMinutes),
      );
    }
  }, [
    activationCalendarLoading,
    activationSteps,
    allSessions,
    authLoading,
    childrenLoading,
    sessionsLoading,
    user,
  ]);

  useEffect(() => {
    if (childrenError && !isMissingDatabaseError(childrenError)) {
      showError(`שגיאה בטעינת מטופלים: ${(childrenError as Error).message}`);
    }
  }, [childrenError]);

  useEffect(() => {
    if (!therapist) return;
    let active = true;
    invokeApi("organization-context", {
      organization_id: therapist.organizationId,
    }).then(({ data, error }) => {
      if (!active) return;
      if (!error && data?.organization && therapist.organizationRole === "manager" && data.active_organization_id === therapist.organizationId) {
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
  const welcomeName = therapist?.getFirstName() ||
    (typeof user?.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim().split(/\s+/)[0]
      : "");

  const setDashboardSection = (section: PrivateDashboardSection | null) => {
    setActiveSection(section);
    if (location.pathname !== "/dashboard") return;

    const nextHash = section === "patients" ? "#patient-list" : "";
    if (location.hash !== nextHash) {
      pendingSectionNavigation.current = section;
      navigate(`/dashboard${location.search}${nextHash}`, { replace: true });
    }
  };

  const openSummarySection = (
    section: PrivateDashboardSection,
    nextFilter?: DashboardFilter,
  ) => {
    if (nextFilter) setFilter(nextFilter);
    setDashboardSection(section);
  };

  useEffect(() => {
    if (location.pathname !== "/dashboard") return;
    if (pendingSectionNavigation.current !== undefined) {
      const nextSection = pendingSectionNavigation.current;
      pendingSectionNavigation.current = undefined;
      setActiveSection(nextSection);
      return;
    }
    setActiveSection(location.hash === "#patient-list" ? "patients" : null);
  }, [location.hash, location.pathname]);

  useEffect(() => {
    if (
      location.pathname !== "/dashboard"
      || location.hash !== "#patient-list"
      || activeSection !== "patients"
    ) return;
    document.getElementById("patient-list")?.scrollIntoView?.({
      behavior: "smooth",
      block: "start",
    });
  }, [activeSection, location.hash, location.pathname]);

  const handleBriefingFilter = (next: BriefingFilter) => {
    if (next === "today") {
      if (todayQueue.length === 0) {
        navigate("/calendar");
        return;
      }
      setFilter("all");
      setDashboardSection("attention");
      window.requestAnimationFrame(() => {
        document.getElementById("today-queue")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      });
      return;
    }
    setFilter(next);
    setDashboardSection("patients");
    window.requestAnimationFrame(() => {
      document.getElementById("patient-list")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    });
  };

  const togglePrivateSection = (section: PrivateDashboardSection) => {
    setDashboardSection(activeSection === section ? null : section);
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
    if (sessionCountLoading || (documentedSessionCounts.get(childId) || 0) < 1) {
      showError(sessionCountLoading
        ? "טוען את תיעוד המפגשים. אפשר לנסות שוב בעוד רגע."
        : "יש לתעד לפחות מפגש אחד לפני הפקת המסמך.");
      return;
    }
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
          ? BACKGROUND_GENERATION_MESSAGE
          : `${BACKGROUND_GENERATION_MESSAGE} קובץ Word יישמר גם באזור המסמכים.`,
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
      <div className="flex items-center justify-center p-4 font-sans" dir="rtl">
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

  if (therapist?.organizationRole === "manager" && !therapist?.isAdmin && childrenLoading) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center text-slate-500" dir="rtl">
        <Loader2 className="ml-2 h-5 w-5 animate-spin" />
        טוען את מרחב הארגון...
      </div>
    );
  }

  if (therapist?.organizationRole === "manager" && !therapist?.isAdmin && children.length === 0) {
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
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <Button
                  type="button"
                  className="w-full sm:w-auto h-11 gap-2"
                  onClick={() => navigate("/organization")}
                  data-testid="button-open-organization-workspace"
                >
                  מעבר לרשימת הארגונים
                  <ChevronLeft className="w-4 h-4" />
                </Button>
              </div>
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

        </div>
      </div>
    );
  }

  const limit = therapist?.getLimit(freeChildLimit) || freeChildLimit;
  const isLimitReached = children.length >= limit;
  const isFreeLimitReached =
    therapist?.subscriptionStatus === "free" && isLimitReached;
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

  if (!loading && !childrenError && children.length === 0) {
    return (
      <div className="mx-auto min-w-0 w-full max-w-screen-lg space-y-4" data-testid="private-dashboard" dir="rtl">
        <PrivateWorkspaceHeader
          hasOrganization={Boolean(therapist?.organizationId)}
          userName={welcomeName}
        />
        <PwaInstallBanner />
        <section
          className="overflow-hidden rounded-3xl border border-[#cfe1dc] bg-gradient-to-br from-white via-[#f5faf8] to-[#eaf5f1] shadow-sm"
          data-testid="new-therapist-empty-dashboard"
        >
          <div className="space-y-4 p-5 sm:p-7">
            <span className="inline-flex rounded-full bg-[#dff0eb] px-3 py-1 text-xs font-bold text-[#176b68]">
              מתחילים כאן
            </span>
            <div className="space-y-2">
              <h1 className="text-2xl font-bold leading-tight text-[#14324a] sm:text-3xl">
                פותחים תיק, ומתחילים לעבוד
              </h1>
              <p className="max-w-xl text-sm leading-6 text-slate-600">
                פתחו תיק ראשון כדי לתעד מפגש, להגדיר מטרות ולבנות תוכנית.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <AddChildDialog
                onSuccess={invalidateChildrenForCalendar}
                disabled={isLimitReached}
                trigger={
                  <Button
                    type="button"
                    disabled={isLimitReached}
                    className="min-h-12 w-full gap-2 rounded-xl bg-[#176b68] text-sm font-bold text-white hover:bg-[#125b59]"
                    data-testid="button-open-first-child"
                  >
                    <UserRoundPlus className="h-4 w-4" aria-hidden="true" />
                    פתיחת תיק מטופל ראשון
                  </Button>
                }
              />
              <Button
                type="button"
                variant="outline"
                className="min-h-12 gap-2 rounded-xl border-[#176b68]/30 bg-white text-sm font-bold text-[#176b68]"
                onClick={() => navigate("/child/demo")}
                data-testid="button-preview-demo-child"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                הצצה לתיק לדוגמה
              </Button>
            </div>
            <p className="text-xs leading-5 text-slate-600" data-testid="text-first-child-privacy-hint">
              מספיק שם בדוי או ראשי תיבות וגיל כדי להתחיל.
            </p>
          </div>
        </section>
      </div>
    );
  }

  return (
      <div className="mx-auto min-w-0 w-full max-w-screen-2xl space-y-2 sm:space-y-3" data-testid="private-dashboard">
        <PrivateWorkspaceHeader
          hasOrganization={Boolean(therapist?.organizationId)}
          userName={welcomeName}
        />
        <PwaInstallBanner />
        {children.length > 0 && (
          <TherapistContactReminder
            therapist={therapist}
            userId={user?.id}
            onProfileUpdate={refetchTherapist}
          />
        )}

        <div className={`grid gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2 ${children.length === 0 ? "grid-cols-1" : "grid-cols-2"}`}>
          {children.length > 0 && (
          <Button
            type="button"
            className="h-10 whitespace-nowrap rounded-xl bg-[#176b68] px-2 text-xs font-bold text-white hover:bg-[#125b59] sm:h-11 sm:gap-1.5 sm:px-4 sm:text-sm"
            disabled={loading || children.length === 0}
            onClick={() => {
              if (children.length === 1) {
                setQuickLogChild({ id: children[0].id, name: children[0].name });
                setQuickLogOpen(true);
              } else if (children.length > 1) {
                setQuickLogChildPickerOpen(true);
              }
            }}
            data-testid="button-quick-session-log"
          >
            <Zap className="h-4 w-4" aria-hidden="true" />
            רישום מפגש מהיר
          </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className="h-10 whitespace-nowrap rounded-xl border-[#14324a]/20 px-2 text-xs font-bold text-[#14324a] sm:h-11 sm:gap-1.5 sm:px-4 sm:text-sm"
            onClick={() => navigate("/calendar")}
            data-testid="button-dashboard-calendar"
          >
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            לוח זמנים
          </Button>
          <AddChildDialog
            onSuccess={invalidateChildrenForCalendar}
            disabled={isLimitReached}
            trigger={
              <Button
                type="button"
                variant="outline"
                disabled={isLimitReached}
                className={`h-10 w-full gap-1 rounded-xl border-[#176b68]/30 px-3 text-xs font-bold text-[#176b68] sm:h-11 sm:w-auto sm:gap-1.5 sm:text-sm ${children.length === 0 ? "" : "col-span-2 sm:col-span-1"}`}
                data-testid="button-dashboard-add-child"
              >
                <UserRoundPlus className="h-4 w-4" aria-hidden="true" />
                + מטופל חדש
              </Button>
            }
          />
          {isFreeLimitReached ? (
            <p className="col-span-2 text-[11px] text-amber-700 sm:basis-full">
              החשבון החינמי כולל עד {freeChildLimit} מטופלים פעילים.
            </p>
          ) : null}
        </div>

        <Dialog open={quickLogChildPickerOpen} onOpenChange={setQuickLogChildPickerOpen}>
          <DialogContent className="max-h-[85dvh] max-w-md overflow-y-auto">
            <DialogHeader>
              <DialogTitle>בחירת מטופל לתיעוד מהיר</DialogTitle>
            </DialogHeader>
            <div className="space-y-2">
              {children.map((child) => (
                <Button
                  key={child.id}
                  type="button"
                  variant="outline"
                  className="h-12 w-full justify-start text-right"
                  data-testid={`quick-log-child-${child.id}`}
                  onClick={() => {
                    setQuickLogChild({ id: child.id, name: child.name });
                    setQuickLogChildPickerOpen(false);
                    setQuickLogOpen(true);
                  }}
                >
                  {child.name}
                </Button>
              ))}
            </div>
          </DialogContent>
        </Dialog>

        {/* Quick Session Log Dialog */}
        {quickLogChild && (
          <QuickSessionLog
            childId={quickLogChild.id}
            childName={quickLogChild.name}
            agreedGoals={Array.isArray(children.find(c => c.id === quickLogChild.id)?.yearlyGoals)
              ? normalizeAgreedGoals(
                children.find(c => c.id === quickLogChild.id)?.yearlyGoals?.filter((goal) =>
                  typeof goal === "string" || !goal || goal.status !== "achieved",
                ),
                {
                idPrefix: `child-${quickLogChild.id}`,
                defaultProfession: therapist?.profession || undefined,
                sourceLabel: "מטרות שנתיות",
                },
              )
              : []}
            onSuccess={() => {
              refreshAfterSession();
              invalidateChildrenForCalendar();
            }}
            open={quickLogOpen}
            onOpenChange={setQuickLogOpen}
          />
        )}

        <PrivateDashboardSectionCards
          activeSection={activeSection}
          attentionCount={
            loading || activityLoading || Boolean(childrenError || sessionsError)
              ? null
              : todayQueue.length + unlockedCount + pendingIepCount + unknownMetricEntries.length
          }
          patientCount={children.length}
          activityCount={recentSessions.length}
          onSelect={togglePrivateSection}
        />

        {activeSection === null ? (
          <PrivateDashboardQuickSummary
            treatmentsToday={todayQueue.length}
            openDocumentation={unlockedCount}
            plansDue={pendingIepCount}
            loading={loading || activityLoading}
            onTreatmentsClick={() => openSummarySection("attention")}
            onDocumentationClick={() => openSummarySection("patients", "unlocked")}
            onPlansClick={() => openSummarySection("patients", "iep_due")}
          />
        ) : null}

        {activeSection ? (
          <section
            id="private-dashboard-active-panel"
            aria-labelledby="private-dashboard-active-title"
            data-testid="private-dashboard-active-panel"
            className="min-w-0 space-y-3 rounded-2xl border border-[#14324a]/10 bg-white p-2.5 shadow-sm sm:p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="private-dashboard-active-title" className="flex min-w-0 items-center gap-2 text-base font-bold text-[#14324a]">
                {{
                  attention: "דורש טיפול",
                  patients: "רשימת מטופלים",
                  tools: "פעולות מהירות",
                  activity: "פעילות אחרונה",
                }[activeSection]}
                {activeSection === "patients" ? (
                  <span className="shrink-0 rounded-full bg-[#5fb4a8]/20 px-2 py-0.5 text-[10px] font-semibold text-[#14324a]" data-testid="text-private-list-scope">
                    פרטיים בלבד
                  </span>
                ) : null}
              </h2>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 gap-1 rounded-lg px-2 text-xs text-slate-600"
                onClick={() => setDashboardSection(null)}
                data-testid="button-close-private-dashboard-panel"
              >
                סגור
                <ChevronDown className="h-3.5 w-3.5 rotate-180" aria-hidden="true" />
              </Button>
            </div>

            {activeSection === "attention" ? (
              <>
                {unknownMetricEntries.length > 0
                || childrenLoading
                || sessionsLoading
                || childrenError
                || sessionsError ? (
                  <UnknownMetricReviewList
                    entries={unknownMetricEntries}
                    isLoading={childrenLoading || sessionsLoading}
                    error={childrenError || sessionsError}
                    onOpenSession={(childId, sessionId) => {
                      navigate(`/child/${childId}?section=sessions&sessionId=${encodeURIComponent(sessionId)}`);
                    }}
                  />
                ) : null}
                <MorningBriefing
                  todayPatients={todayQueue.map((item) => item.childName)}
                  unlockedSessionsCount={unlockedCount}
                  pendingIepReviewsCount={pendingIepCount}
                  activeFilter={filter === "all" ? undefined : filter}
                  onFilter={handleBriefingFilter}
                />

            {todayQueue.length > 0 && <section id="today-queue" aria-labelledby="today-queue-title" className="space-y-3 scroll-mt-4 rounded-3xl border border-[#5fb4a8]/30 bg-[#eef6f4] p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <h2 id="today-queue-title" className="text-lg font-bold flex items-center gap-2 text-[#14324a]">
                  <Clock className="text-[#d9822b] w-5 h-5" aria-hidden="true" />
                  <span>הלו"ז שלי להיום</span>
                </h2>
                <Button variant="ghost" size="sm" onClick={() => navigate('/calendar')} className="text-[#14324a] text-xs font-semibold gap-1 h-9 px-3 hover:bg-[#14324a]/5">
                  ללוח המלא <ChevronLeft className="w-3 h-3" />
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-3">
                {todayQueue.length > 0 ? (
                  todayQueue.map((item) => {
                    return (
                      <Card key={item.childId} className="rounded-2xl border-[#14324a]/10 bg-white shadow-none">
                        <CardContent className="p-3 md:p-4 space-y-2">
                          <div className="flex items-start justify-between gap-3">
                            <button
                              type="button"
                              className="flex items-center gap-3 min-w-0 text-right"
                              onClick={() => navigate(`/child/${item.childId}`)}
                            >
                              <div className="w-14 h-12 bg-[#14324a] rounded-xl flex items-center justify-center font-mono text-sm text-[#f2a65a] font-bold tabular-nums shrink-0">
                                {item.time || "—"}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-[#14324a] truncate">{item.childName}</p>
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
                                disabled={creating?.childId === item.childId || sessionCountLoading || (documentedSessionCounts.get(item.childId) || 0) < 1}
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
                                  disabled={creating?.childId === item.childId || sessionCountLoading || (documentedSessionCounts.get(item.childId) || 0) < 1}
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
                ) : null}
              </div>
            </section>}
              </>
            ) : null}

            {activeSection === "patients" ? (
            <section id="patient-list" aria-label="רשימת מטופלים פרטיים" className="space-y-2 scroll-mt-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    placeholder="חיפוש לפי שם..."
                    aria-label="חיפוש מטופל פרטי לפי שם"
                    data-testid="input-search-private-patients"
                    type="search"
                    className="h-9 w-full rounded-lg border border-[#14324a]/15 bg-white px-3 pr-9 text-sm outline-none transition-colors focus:border-[#f2a65a] focus:ring-2 focus:ring-[#f2a65a]/30"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1" role="group" aria-label="סינון מטופלים">
                {filterChips.map((chip) => (
                  <Button
                    key={chip.id}
                    size="sm"
                    variant="ghost"
                    aria-pressed={filter === chip.id}
                    className={`h-7 rounded-full px-2.5 text-[11px] font-semibold ${filter === chip.id ? "bg-[#14324a] text-[#f4efe6] hover:bg-[#14324a] hover:text-[#f4efe6]" : "bg-white text-[#14324a] ring-1 ring-[#14324a]/15 hover:ring-[#f2a65a]"}`}
                    onClick={() => setFilter(chip.id)}
                  >
                    {chip.label}
                  </Button>
                ))}
                {filter === "iep_due" && (
                  <Button size="sm" variant="ghost" aria-pressed="true" className="h-8 rounded-full bg-[#14324a] px-3 text-xs font-semibold text-[#f4efe6] hover:bg-[#14324a] hover:text-[#f4efe6]" onClick={() => setFilter("all")}>
                    תל"א לבדיקה
                  </Button>
                )}
              </div>

              {loading ? (
                <div className="space-y-2" data-testid="patient-list-items">
                  {[1, 2, 3, 4].map((i) => (
                    <Card key={i} className="border-slate-100 shadow-none">
                      <CardContent className="flex items-center gap-3 p-2.5">
                        <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
                        <div className="min-w-0 flex-1 space-y-1">
                          <Skeleton className="h-4 w-28" />
                          <Skeleton className="h-3 w-44 max-w-full" />
                        </div>
                        <div className="hidden gap-2 sm:flex">
                          <Skeleton className="h-8 w-24" />
                          <Skeleton className="h-8 w-24" />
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
                  <Button variant="outline" size="sm" onClick={invalidateChildrenForCalendar}>
                    נסה שוב
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100" data-testid="patient-list-items">
                  {filteredChildren.length > 0 ? (
                    filteredChildren.map((child) => {
                      const last = latestSession(allSessions, child.id);
                      const iepBadge = iepBadgeForChild(iepReports, child.id);
                      const nextMeeting = nextMeetingLabel(child.schedule);
                      const lastStatus: NoteStatus | null = last
                        ? last.is_locked ? "locked" : "draft"
                        : null;
                      return (
                        <div key={child.id} className="flex min-h-[60px] min-w-0 items-center gap-2 py-1.5">
                            <button
                              type="button"
                              className="flex min-h-[48px] min-w-0 flex-1 items-center gap-2 rounded-lg px-1 text-right hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176b68]"
                              onClick={() => navigate(`/child/${child.id}`)}
                              aria-label={`פתיחת תיק מטופל: ${child.name}`}
                              data-testid={`private-patient-row-${child.id}`}
                            >
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#5fb4a8]/20 text-sm font-bold text-[#14324a]" aria-hidden="true">
                                {child.name.trim().charAt(0) || "?"}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex min-w-0 items-center gap-2">
                                  <span
                                    className="min-w-0 truncate text-sm font-semibold text-[#14324a]"
                                    dir="auto"
                                    title={child.name}
                                    data-testid={`private-patient-name-${child.id}`}
                                  >
                                    {child.name}
                                  </span>
                                  <span
                                    className={`min-w-0 max-w-[7rem] truncate rounded-full px-1.5 py-0.5 text-[0.625rem] font-bold sm:text-xs ${iepClass(iepBadge)}`}
                                    title={IEP_BADGE_LABEL[iepBadge]}
                                  >
                                    {IEP_BADGE_LABEL[iepBadge]}
                                  </span>
                                </span>
                                <span className="mt-0.5 block truncate text-[10px] text-slate-500">
                                  {nextMeeting ? `המפגש הבא: ${nextMeeting}` : "אין לוח שבועי"}
                                  {" · "}
                                  {last
                                    ? `תיעוד אחרון ${formatAppDate(last.date)}${lastStatus ? ` (${NOTE_STATUS_LABEL[lastStatus]})` : ""}`
                                    : "אין תיעוד"}
                                </span>
                              </span>
                              <ChevronLeft className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                            </button>
                            <Button
                              type="button"
                              size="sm"
                              className="h-auto min-h-11 w-[5.75rem] shrink-0 whitespace-normal rounded-lg bg-[#14324a] px-1.5 py-1 text-center text-xs leading-tight text-[#f4efe6] hover:bg-[#1d4462] sm:w-auto sm:px-2.5"
                              onClick={() => navigate(`/child/${child.id}?report=1`)}
                              aria-label={`עדכן תל״א: ${child.name}`}
                              data-testid={`button-update-private-patient-iep-${child.id}`}
                            >
                              עדכן תל״א
                            </Button>
                        </div>
                      );
                    })
                  ) : (
                    <div className="text-center py-8 bg-white rounded-2xl border border-dashed border-[#14324a]/20 flex flex-col items-center justify-center gap-3">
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
            ) : null}

            {activeSection === "tools" ? (
              <div className="space-y-3">
                <DashboardQuickActions
                  children={children}
                  childrenLoading={childrenLoading}
                  childrenRefreshing={childrenRefreshing}
                  childrenError={childrenError}
                  onRetryChildren={refetchChildren}
                  profession={therapist?.profession}
                  documentedSessionCounts={documentedSessionCounts}
                  sessionCountLoading={sessionCountLoading}
                  addChildDisabled={isLimitReached}
                  showAddChildAction={false}
                  onChildAdded={invalidateChildrenForCalendar}
                  onParentSummary={(childId) => void startReport(childId, "parent_snapshot")}
                  onDocumentationSuccess={() => {
                    refreshAfterSession();
                    invalidateChildrenForCalendar();
                  }}
                  onOpenChild={(childId, query = "") => navigate(`/child/${childId}${query}`)}
                  onOpenPrivacy={() => navigate("/privacy")}
                />
              </div>
            ) : null}

            {activeSection === "activity" ? (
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
            ) : null}
          </section>
        ) : null}
      </div>
  );
};

export default Dashboard;
