/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import {
  ArrowRight,
  ClipboardList,
  BrainCircuit,
  Target,
  FileDown,
  TrendingUp,
  Activity,
  CalendarPlus,
  Trash2,
  CheckCircle2,
  Circle,
  Lock,
  Unlock,
  Heart,
  Sparkles,
  Loader2,
  Plus,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  getPendingJob,
  listDocumentDeliveries,
  resumePendingJob,
  retryDocumentDelivery,
  startOneClickReport,
} from '@/lib/smartContent';
import { downloadChildDossier, openReportDocx } from '@/utils/iepDocx';
import { showError, showSuccess } from '@/utils/toast';
import { formatAppDate } from '@/lib/utils';
import { isArchivedIepReport } from '@/lib/status-labels';
import {
  userFacingGenerationMessage,
  BACKGROUND_GENERATION_MESSAGE,
} from '@/lib/generation-alerts';
import SessionDialog from '@/components/SessionDialog';
import AddEventDialog from '@/components/AddEventDialog';
import { VisualWorksheetDocxDialog } from '@/components/VisualWorksheetDocxDialog';
import EditChildDialog from '@/components/EditChildDialog';
import InitialObservationDialog from '@/components/InitialObservationDialog';
import { AgreedGoalsSummary } from '@/components/AgreedGoalsSummary';
import { ChildIdentityBar } from '@/components/ChildIdentityBar';
import { GoalSessionProgress } from '@/components/GoalSessionProgress';
import { getLastSessionGoalContext, latestGoalPracticeDates, latestGoalStatuses } from '@/lib/session-loop';
import { normalizeAgreedGoals, type AgreedGoal } from '@/lib/agreed-goals';
import { resolveWorksheetProfession } from '@workspace/stepup-catalog/worksheet-professions';
import ParentConversationDialog from '@/components/ParentConversationDialog';
import OnboardingWizard from '@/components/OnboardingWizard';
import AIReportCard from '@/components/AIReportCard';
const SessionProgressChart = React.lazy(() => import('@/components/SessionProgressChart'));
import ClinicalInsights from '@/components/ClinicalInsights';
import {
  applyGoalProgressUpdates,
  formatSessionSummaryForDisplay,
  normalizeApprovedGoals,
  parseWorkedGoalIds,
} from '@/lib/goal-progress';
import CollaboratorsDialog from '@/components/CollaboratorsDialog';
import AIAgentPanel from '@/components/AIAgentPanel';
import { Session } from '@/lib/models';
import { useTherapist } from '@/hooks/use-therapist';
import { useAIReports } from '@/hooks/use-ai-reports';
import { useChild } from '@/hooks/use-children';
import { useChildSessions } from '@/hooks/use-sessions';
import { useAuth } from '@/components/AuthProvider';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Copy, Check, Eye } from 'lucide-react';
import { Input } from "@/components/ui/input";
import { displayStoredStatusOptions } from '@/utils/questionnaire-storage';
import PreparationWorkspace from '@/components/PreparationWorkspace';
import { normalizeDiagnosisForDisplay } from '@/utils/diagnosis';
import { deleteUnlockedChildSession } from '@/utils/delete-child-session';
import { PrivateSharedPlansPanel } from "@/components/PrivateSharedPlansPanel";

const ChildProfile = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [copiedSessionId, setCopiedSessionId] = useState<string | null>(null);
  const [quickSessionOpen, setQuickSessionOpen] = useState(false);
  const [quickSessionGoal, setQuickSessionGoal] = useState<AgreedGoal | null>(null);
  const [sessionPrefill, setSessionPrefill] = useState<{
    date?: string;
    time?: string;
    calendarEventId?: string;
  } | null>(null);
  const { user, loading: authLoading } = useAuth();
  const { therapist } = useTherapist();
  const quickAction = searchParams.get('action');
  const requestedSection = searchParams.get("section");
  const initialSection = searchParams.get("sessionId")
    ? "sessions"
    : requestedSection === "iep_summaries" || requestedSection === "profile"
    ? requestedSection
    : "sessions";
  const [activeTab, setActiveTab] = useState(searchParams.get("report") ? "iep_summaries" : initialSection);
  const reportsEnabled = true;
  const { reports, loading: reportsLoading } = useAIReports(id, reportsEnabled);
  const { data: deliveries = [] } = useQuery({
    queryKey: ["document-deliveries", id],
    queryFn: () => listDocumentDeliveries(id!),
    enabled: Boolean(id && user && activeTab === 'iep_summaries'),
  });
  const deliveriesByReportId = React.useMemo(
    () => new Map(deliveries.map((delivery) => [delivery.reportId, delivery])),
    [deliveries],
  );

  const { data: child = null, isLoading: childLoading, error: childError } = useChild(id);
  const { data: sessions = [], isLoading: sessionsLoading } = useChildSessions(
    id,
    activeTab === 'sessions' || quickSessionOpen,
  );

  const loading = authLoading || childLoading;
  const existingIep = reports.find(r => r.type === 'iep');
  const agreedGoals = React.useMemo(() => {
    const reportGoalContent = (existingIep?.content || {}) as Record<string, unknown>;
    const childId = child?.id || id || "child";
    const currentProfession = resolveWorksheetProfession(therapist?.profession);
    const reportProfession = resolveWorksheetProfession(existingIep?.therapist_profession);
    const planBelongsToCurrentProfession =
      !existingIep?.therapist_profession ||
      !currentProfession ||
      reportProfession === currentProfession;
    const planAgreedGoals = planBelongsToCurrentProfession
      ? normalizeAgreedGoals(reportGoalContent.goals, {
          idPrefix: `iep-${existingIep?.id || childId}`,
          defaultProfession: therapist?.profession || undefined,
          sourceLabel: "תל״א אישית",
        })
      : [];
    return planAgreedGoals.length
      ? planAgreedGoals
      : normalizeAgreedGoals(child?.yearlyGoals, {
          idPrefix: `child-${childId}`,
          defaultProfession: therapist?.profession || undefined,
          sourceLabel: "מטרות שנשמרו בתיק",
        });
  }, [existingIep?.content, existingIep?.id, existingIep?.therapist_profession, child?.id, child?.yearlyGoals, therapist?.profession, id]);
  const lastSessionContext = React.useMemo(
    () => getLastSessionGoalContext(
      agreedGoals,
      user?.id ? sessions.filter((session) => session.therapist_id === user.id) : [],
      "private",
    ),
    [agreedGoals, sessions, user?.id],
  );
  const sessionsForWorksheet = React.useMemo(
    () => user?.id ? sessions.filter((session) => session.therapist_id === user.id) : [],
    [sessions, user?.id],
  );

  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStartStep, setWizardStartStep] = useState<'profile' | 'goals' | 'generate'>('profile');
  const [creatingKind, setCreatingKind] = useState<'summary' | 'parent_snapshot' | null>(null);
  const quickActionHandledRef = React.useRef(false);
  const sessionLaunchHandledRef = React.useRef(false);

  const [lockSessionDialogOpen, setLockSessionDialogOpen] = useState(false);
  const [deleteSessionDialogOpen, setDeleteSessionDialogOpen] = useState(false);
  const [deletingSession, setDeletingSession] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [openingIepDocx, setOpeningIepDocx] = useState(false);
  const [exportingDossier, setExportingDossier] = useState(false);
  const invalidateDeliveries = () =>
    queryClient.invalidateQueries({ queryKey: ["document-deliveries", id] });

  // Redirect unauthenticated users to login. Admins stay here — they also treat children.
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate('/auth');
    }
  }, [authLoading, user, navigate]);

  // If the child fails to load (not found / no access), return to the dashboard.
  useEffect(() => {
    if (childError && user) {
      showError("שגיאה בטעינת נתוני מטופל");
      navigate('/dashboard');
    }
  }, [childError, user, navigate]);

  // Track whether a generator dialog is open, so the background resume below
  // doesn't duplicate the toast the dialog itself shows on completion.
  const generatorOpenRef = React.useRef(false);
  useEffect(() => {
    generatorOpenRef.current = wizardOpen;
  }, [wizardOpen]);

  useEffect(() => {
    if (searchParams.get("report") || searchParams.get("section") === "iep_summaries") {
      setActiveTab("iep_summaries");
    } else if (searchParams.get("sessionId")) {
      setActiveTab("sessions");
    } else if (searchParams.get("section") === "profile" || searchParams.get("section") === "sessions") {
      setActiveTab(searchParams.get("section") as "profile" | "sessions");
    }
  }, [searchParams]);

  useEffect(() => {
    const requestedSessionId = searchParams.get("sessionId");
    if (!requestedSessionId || authLoading || childLoading || sessionsLoading || !child) return;

    const linkedSession = sessions.find((session) => session.id === requestedSessionId);
    if (!linkedSession) {
      showError("התיעוד המקושר אינו זמין בתיק הזה או בהרשאות הנוכחיות.");
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("sessionId");
      setSearchParams(nextParams, { replace: true });
      return;
    }

    if (searchTerm) {
      setSearchTerm("");
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(`private-session-${linkedSession.id}`);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [authLoading, child, childLoading, searchParams, searchTerm, sessions, sessionsLoading, setSearchParams]);

  useEffect(() => {
    if (searchParams.get("sessionAction") !== "add") {
      sessionLaunchHandledRef.current = false;
      return;
    }
    if (sessionLaunchHandledRef.current || authLoading || childLoading) return;

    sessionLaunchHandledRef.current = true;
    const nextParams = new URLSearchParams(searchParams);
    ["sessionAction", "sessionDate", "sessionTime", "calendarEventId"].forEach((key) => nextParams.delete(key));
    setSearchParams(nextParams, { replace: true });

    if (!user || !child || child.therapistId !== user.id) {
      showError("אין לך הרשאה לתעד מפגש עבור הילד/ה הזה/ו.");
      return;
    }

    const requestedDate = searchParams.get("sessionDate") || "";
    const requestedTime = searchParams.get("sessionTime") || "";
    const requestedCalendarEventId = searchParams.get("calendarEventId") || "";
    const date = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : undefined;
    const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(requestedTime) ? requestedTime : undefined;
    const calendarEventId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedCalendarEventId)
      ? requestedCalendarEventId
      : undefined;
    setSessionPrefill({ date, time, calendarEventId });
    setActiveTab("sessions");
    setQuickSessionOpen(true);
  }, [authLoading, child, childLoading, searchParams, setSearchParams, user]);

  // Refresh recovery: if a generation job was in flight when the page was
  // refreshed/left, resume polling it in the background so the finished
  // plan/report appears on return to the child profile.
  useEffect(() => {
    if (!id || !user) return;
    const jobCopy: Record<string, string> = {
      initial_iep: 'התל"א שהופק ברקע מוכן',
      progress_check: 'סיכום הטיפול שהופק ברקע מוכן',
      summary: 'סיכום הטיפול שהופק ברקע מוכן',
      parent_snapshot: 'העדכון להורים שהופק ברקע מוכן',
    };
    for (const jobType of Object.keys(jobCopy)) {
      if (!getPendingJob(id, jobType)) continue;
      resumePendingJob(id, jobType)
        .then((res) => {
          if (!res || res.error || !res.data) return;
          queryClient.invalidateQueries({ queryKey: ["reports", id] });
          queryClient.invalidateQueries({ queryKey: ["child", id] });
          invalidateDeliveries();
          if (!generatorOpenRef.current) {
            showSuccess(jobCopy[jobType]);
          }
        })
        .catch(() => {
          // Silent: the notifier surfaces errors when the user retries.
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, user]);

  // Child profile edits also surface on the Dashboard/Calendar lists (name, schedule).
  const invalidateChild = () => {
    queryClient.invalidateQueries({ queryKey: ["child", id] });
    queryClient.invalidateQueries({ queryKey: ["children"] });
  };

  // Session changes surface in the child view, Dashboard recent activity and Calendar.
  const invalidateSessions = () => {
    queryClient.invalidateQueries({ queryKey: ["sessions"] });
  };



  const handleToggleSessionLock = async (targetSessionId = selectedSessionId) => {
    if (!targetSessionId) return;
    if (!child) return;
    const session = sessions.find(s => s.id === targetSessionId);
    if (!session) return;
    const newLockState = !session.is_locked;
    const { error } = await supabase
      .from('sessions')
      .update({ is_locked: newLockState })
      .eq('id', targetSessionId)
      .eq('child_id', child.id)
      .eq('is_locked', session.is_locked);
    if (error) showError("שגיאה בעדכון נעילת המפגש");
    else {
      invalidateSessions();
      showSuccess(newLockState ? "המפגש ננעל" : "המפגש נפתח");
    }
    setLockSessionDialogOpen(false);
    setSelectedSessionId(null);
  };

  const handleDeleteSession = async () => {
    if (!selectedSessionId || deletingSession) return;
    if (!child) return;
    const session = sessions.find(s => s.id === selectedSessionId);
    if (!session || session.is_locked) {
      showError("מפגש נעול לא ניתן למחיקה");
      setDeleteSessionDialogOpen(false);
      setSelectedSessionId(null);
      return;
    }
    setDeletingSession(true);
    try {
      const { deleted, error } = await deleteUnlockedChildSession(child.id, selectedSessionId);
      if (error) {
        await queryClient.invalidateQueries({ queryKey: ["sessions"] });
        showError("שגיאה במחיקת המפגש");
      } else if (!deleted) {
        await queryClient.invalidateQueries({ queryKey: ["sessions", "child", child.id] });
        showError("המפגש לא נמחק או שכבר הוסר. הרשימה עודכנה.");
      } else {
        queryClient.setQueryData<Session[]>(
          ["sessions", "child", child.id],
          (current) => current?.filter((item) => item.id !== selectedSessionId),
        );
        invalidateSessions();
        showSuccess("המפגש נמחק בהצלחה");
      }
    } catch {
      await queryClient.invalidateQueries({ queryKey: ["sessions"] });
      showError("לא ניתן לאשר שהמפגש נמחק. הרשימה עודכנה; בדוק אם הוא עדיין מופיע.");
    } finally {
      setDeletingSession(false);
      setDeleteSessionDialogOpen(false);
      setSelectedSessionId(null);
    }
  };

  const updateGoalStatus = async (goalId: string, newStatus: 'not_started' | 'in_progress' | 'achieved') => {
    if (!child) return;

    const approvedGoals = normalizeApprovedGoals(child.yearlyGoals || []);
    if (!approvedGoals.some((goal) => goal.id === goalId)) {
      showError("מטרת הטיפול אינה שייכת למטופל הזה");
      return;
    }
    const updatedGoals = applyGoalProgressUpdates(child.yearlyGoals || [], [{ goalId, status: newStatus }]);
    const { error } = await supabase.from('children').update({ yearly_goals: updatedGoals }).eq('id', child.id);

    if (error) {
      showError("שגיאה בעדכון סטטוס המטרה");
    } else {
      queryClient.invalidateQueries({ queryKey: ["child", id] });
      showSuccess("סטטוס המטרה עודכן");
    }
  };

  const startOneClick = async (type: 'summary' | 'parent_snapshot') => {
    if (!child || creatingKind) return;
    setCreatingKind(type);
    setActiveTab('iep_summaries');
    try {
      const { error, alreadyDone } = await startOneClickReport({
        type,
        childId: child.id,
        profession: therapist?.profession,
      });
      if (error) throw error;
      if (alreadyDone) {
        queryClient.invalidateQueries({ queryKey: ["reports", id] });
        invalidateDeliveries();
        showSuccess(type === 'parent_snapshot' ? 'העדכון להורים מוכן' : 'סיכום הטיפול מוכן');
        return;
      }
      showSuccess(type === 'parent_snapshot'
        ? BACKGROUND_GENERATION_MESSAGE
        : `${BACKGROUND_GENERATION_MESSAGE} קובץ Word יישמר גם באזור המסמכים.`);
      resumePendingJob(child.id, type)
        .then(() => {
          queryClient.invalidateQueries({ queryKey: ["reports", id] });
          invalidateDeliveries();
        })
        .catch(() => {
          queryClient.invalidateQueries({ queryKey: ["reports", id] });
          invalidateDeliveries();
        });
    } catch (err: any) {
      showError(userFacingGenerationMessage(err?.message, 'שגיאה ביצירת המסמך'));
    } finally {
      setCreatingKind(null);
    }
  };

  const handleRetryDelivery = async (reportId: string) => {
    try {
      await retryDocumentDelivery(reportId);
      invalidateDeliveries();
      showSuccess("המסמך נשלח מחדש");
    } catch {
      showError("לא ניתן לשלוח מחדש את המסמך כרגע");
      throw new Error("retry failed");
    }
  };

  const launchWizard = (startStep: 'profile' | 'goals' | 'generate') => {
    setWizardStartStep(startStep);
    setWizardOpen(true);
  };

  useEffect(() => {
    quickActionHandledRef.current = false;
  }, [id, quickAction]);

  useEffect(() => {
    if (!child || reportsLoading || quickAction !== 'iep' || quickActionHandledRef.current) return;
    const existingIep = reports.find((report) => report.type === 'iep');
    const mostRecentIep = existingIep ?? reports.find((report) => report.type === 'iep_archive');
    const priorGoals = Array.isArray((mostRecentIep?.content as any)?.goals)
      ? (mostRecentIep?.content as any).goals
          .map((goal: any) => (typeof goal === 'string' ? goal : goal?.description))
          .filter((goal: unknown): goal is string => typeof goal === 'string' && goal.trim().length > 0)
      : (child.yearlyGoals || [])
          .map((goal: any) => (typeof goal === 'string' ? goal : goal?.description))
          .filter((goal: unknown): goal is string => typeof goal === 'string' && goal.trim().length > 0);
    quickActionHandledRef.current = true;
    setActiveTab('iep_summaries');
    launchWizard(
      !child.isProfileComplete()
        ? 'profile'
        : priorGoals.length > 0
          ? 'generate'
          : 'goals',
    );
  }, [child, quickAction, reports, reportsLoading]);

  const handleCopySession = (session: Session) => {
    navigator.clipboard.writeText(formatSessionSummaryForDisplay(session.observations));
    setCopiedSessionId(session.id);
    showSuccess("התיעוד הועתק ללוח");
    setTimeout(() => setCopiedSessionId(null), 2000);
  };

  const closeLinkedSession = (open: boolean) => {
    if (open) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("sessionId");
    setSearchParams(nextParams, { replace: true });
  };

  if (loading) {
    return (
        <div className="space-y-8">
          <div className="flex justify-between">
            <Skeleton className="h-10 w-32" />
            <div className="flex gap-2">
              <Skeleton className="h-10 w-32" />
              <Skeleton className="h-10 w-32" />
            </div>
          </div>
          <Skeleton className="h-48 w-full rounded-3xl" />
        </div>
    );
  }

  if (!child) return null;

  const filteredSessions = sessions.filter(s =>
    s.observations.toLowerCase().includes(searchTerm.toLowerCase()) ||
    formatAppDate(s.date).includes(searchTerm)
  );

  const isProfileComplete = child.isProfileComplete();
  const yearlyGoals = Array.isArray(child.yearlyGoals) ? child.yearlyGoals : [];
  const storedGoalStatuses = Object.fromEntries(
    normalizeApprovedGoals(yearlyGoals).map((goal) => [goal.id, goal.status]),
  );
  const agreedGoalStatuses = {
    ...storedGoalStatuses,
    ...latestGoalStatuses(agreedGoals, sessions, "private"),
  };
  const lastPracticedAt = latestGoalPracticeDates(agreedGoals, sessions, "private");
  const worksheetGoalStatuses = latestGoalStatuses(
    agreedGoals,
    sessionsForWorksheet,
    "private",
  );
  const worksheetApprovedGoals = agreedGoals.map((goal) => ({
    ...goal,
    status:
      worksheetGoalStatuses[goal.id] ||
      goal.status ||
      storedGoalStatuses[goal.id] ||
      "not_started",
  }));
  const openQuickSession = (goal?: AgreedGoal) => {
    setQuickSessionGoal(goal || null);
    setActiveTab("sessions");
    setQuickSessionOpen(true);
  };
  const toggleChildSection = (section: "sessions" | "iep_summaries" | "profile") => {
    setActiveTab(section);
  };
  const achievedGoals = yearlyGoals.filter(g => g.status === 'achieved').length;
  const progressPercentage = yearlyGoals.length > 0 ? (achievedGoals / yearlyGoals.length) * 100 : 0;
  
  const iepHistory = reports.filter(r => r.type === 'iep' || r.type === 'iep_archive' || isArchivedIepReport(r));
  const summaryReports = reports.filter((r) => (r.type === 'progress' || r.type === 'summary') && !isArchivedIepReport(r));

  // Most recent prior IEP (active, else newest archive) — used to pre-fill the
  // new annual plan's goal-approval step so continuity is preserved.
  const mostRecentIep = existingIep ?? iepHistory[0];
  const priorGoals: string[] = (() => {
    const content = (mostRecentIep?.content || {}) as Record<string, any>;
    if (Array.isArray(content.goals) && content.goals.length > 0) {
      const fromIep = content.goals
        .map((g: any) => (typeof g === 'string' ? g : g?.description))
        .filter(
          (goal: unknown): goal is string =>
            typeof goal === 'string' && goal.trim().length > 0,
        );
      if (fromIep.length > 0) return fromIep;
    }
    // Fallback: approved goals stored on the child (intake / manual entry).
    return (child?.yearlyGoals || [])
      .map((g: any) => (typeof g === 'string' ? g : g?.description))
      .filter(
        (goal: unknown): goal is string =>
          typeof goal === 'string' && goal.trim().length > 0,
      );
  })();

  const observationChips = [
    ...displayStoredStatusOptions(child.sensoryStatus).map((label) => ({
      label,
      className: "bg-blue-50 text-blue-700",
    })),
    ...displayStoredStatusOptions(child.motorGrossStatus).map((label) => ({
      label,
      className: "bg-purple-50 text-purple-700",
    })),
    ...displayStoredStatusOptions(child.motorFineStatus).map((label) => ({
      label,
      className: "bg-green-50 text-green-700",
    })),
  ];

  return (
      <div className="min-w-0 space-y-5 pb-[calc(7rem+env(safe-area-inset-bottom))] md:pb-20">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 md:gap-4">
          <Button variant="ghost" onClick={() => navigate('/dashboard')} className="gap-2 -mr-2 text-xs md:text-sm" data-testid="button-back-to-child-list">
            <ArrowRight className="w-4 h-4" />
            חזרה לרשימת המטופלים
          </Button>
        </div>

        <ChildIdentityBar
          name={child.name}
          details={`${child.getAgeDisplay()} · ${normalizeDiagnosisForDisplay(child.diagnosis) || "ללא אבחנה פורמלית"}`}
          tags={[
            "תיק פרטי",
            child.isLocked ? "התיק נעול" : "תיק פעיל",
            ...(therapist?.id ? [child.therapistId === therapist.id ? "מטפל/ת אחראי/ת" : "גישה משותפת"] : []),
            therapist?.profession || "מטפל/ת",
          ]}
          testId="private-child-identity"
        />

        <Card className="border-none shadow-sm" data-testid="child-profile-actions">
          <CardContent className="space-y-3 p-4 md:p-5">
            <h2 className="text-sm font-bold text-slate-700">פעולות מהירות בתיק</h2>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 xl:grid-cols-5">
              <div className="min-w-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center [&_button]:whitespace-normal [&_button]:px-2 [&_button]:text-center">
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto min-h-11 w-full whitespace-normal px-2 text-center"
                  disabled={exportingDossier}
                  onClick={async () => {
                    if (exportingDossier) return;
                    setExportingDossier(true);
                    try {
                      await downloadChildDossier(child.id, child.name);
                    } finally {
                      setExportingDossier(false);
                    }
                  }}
                  data-testid="button-export-child-dossier"
                >
                  {exportingDossier ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
                  ייצוא תיק ילד מלא
                </Button>
              </div>
              <div className="min-w-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center [&_button]:whitespace-normal [&_button]:px-2 [&_button]:text-center">
                <Button
                  type="button"
                  className="h-auto min-h-11 w-full whitespace-normal px-2 text-center"
                  onClick={() => openQuickSession()}
                  data-testid="button-open-child-session"
                >
                  <ClipboardList className="h-4 w-4 shrink-0" />
                  מפגש חדש
                </Button>
              </div>
              <div className="min-w-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center [&_button]:whitespace-normal [&_button]:px-2 [&_button]:text-center">
                {user?.id === child.therapistId ? (
                  <AddEventDialog
                    children={[child]}
                    initialChildId={child.id}
                    initialChildType="private"
                    onSuccess={() => void queryClient.invalidateQueries({ queryKey: ["calendar_events"] })}
                    trigger={
                      <Button
                        type="button"
                        variant="outline"
                        className="h-auto min-h-11 w-full whitespace-normal px-2 text-center"
                        data-testid="button-add-child-calendar-event"
                      >
                        <CalendarPlus className="h-4 w-4 shrink-0" />
                        הוספה ליומן
                      </Button>
                    }
                  />
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto min-h-11 w-full whitespace-normal px-2 text-center"
                    disabled
                    title="רק בעל/ת התיק יכול/ה לשייך את הילד/ה ליומן הפרטי"
                    data-testid="button-add-child-calendar-event-disabled"
                  >
                    <CalendarPlus className="h-4 w-4 shrink-0" />
                    אין הרשאת יומן
                  </Button>
                )}
              </div>
              <div className="min-w-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center [&_button]:whitespace-normal [&_button]:px-2 [&_button]:text-center">
                <VisualWorksheetDocxDialog
                  child={child}
                  profession={therapist?.profession}
                  approvedGoals={worksheetApprovedGoals}
                  sessions={sessionsForWorksheet}
                  onCompleteProfile={() => launchWizard("profile")}
                />
              </div>
              <div className="min-w-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center [&_button]:whitespace-normal [&_button]:px-2 [&_button]:text-center">
                <InitialObservationDialog
                  child={child}
                  agreedGoals={reportsLoading ? undefined : agreedGoals}
                  onSuccess={invalidateChild}
                  trigger={
                    <Button variant="outline" className="h-auto min-h-11 w-full whitespace-normal px-2 text-center">
                      תצפיות
                    </Button>
                  }
                />
              </div>
              <div className="min-w-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center [&_button]:whitespace-normal [&_button]:px-2 [&_button]:text-center">
                <EditChildDialog
                  child={child}
                  onSuccess={invalidateChild}
                  therapistProfession={therapist?.profession}
                  trigger={
                    <Button variant="outline" className="h-auto min-h-11 w-full whitespace-normal px-2 text-center">
                      עריכת פרטי מטופל
                    </Button>
                  }
                />
              </div>
              <div className="min-w-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center [&_button]:whitespace-normal [&_button]:px-2 [&_button]:text-center">
                <ParentConversationDialog
                  child={child}
                  onSuccess={invalidateChild}
                  trigger={
                    <Button variant="outline" className="h-auto min-h-11 w-full whitespace-normal px-2 text-center">
                      שיחת הורים
                    </Button>
                  }
                />
              </div>
              {user?.id === child.therapistId && (
                <div className="min-w-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center [&_button]:whitespace-normal [&_button]:px-2 [&_button]:text-center">
                  <CollaboratorsDialog
                    childId={id}
                    childName={child.name}
                    reportId={existingIep?.id}
                    reportTitle={existingIep?.title}
                  />
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <AgreedGoalsSummary
          goals={agreedGoals}
          loading={reportsLoading}
          privateMode
          goalStatuses={agreedGoalStatuses}
          lastPracticedAt={lastPracticedAt}
          onQuickRecordGoal={openQuickSession}
        />

        <div className="w-full min-w-0 space-y-4" dir="rtl">
          <div className="space-y-2">
            <h2 className="text-sm font-bold text-slate-700">מה תרצה לפתוח בתיק?</h2>
            <div role="group" aria-label="בחירת תוכן בתיק" className="grid w-full grid-cols-1 gap-2 sm:grid-cols-3" data-testid="child-section-picker">
              <button
                type="button"
                aria-pressed={activeTab === "sessions"}
                aria-expanded={activeTab === "sessions"}
                onClick={() => toggleChildSection("sessions")}
                className={`min-h-16 w-full rounded-xl border p-3 text-right transition-colors ${
                  activeTab === "sessions" ? "border-primary bg-primary/5 shadow-sm" : "border-slate-200 bg-white hover:border-primary/40"
                }`}
                data-testid="child-section-sessions"
              >
                <span className="flex items-center gap-2 text-sm font-bold">
                  <ClipboardList className="h-4 w-4 text-primary" />
                  מפגשים ותיעוד
                </span>
                <span className="text-xs font-normal text-slate-500">מפגשים, הכנה ומעקב מטרות</span>
              </button>
              <button
                type="button"
                aria-pressed={activeTab === "iep_summaries"}
                aria-expanded={activeTab === "iep_summaries"}
                onClick={() => toggleChildSection("iep_summaries")}
                className={`min-h-16 w-full rounded-xl border p-3 text-right transition-colors ${
                  activeTab === "iep_summaries" ? "border-primary bg-primary/5 shadow-sm" : "border-slate-200 bg-white hover:border-primary/40"
                }`}
                data-testid="child-section-reports"
              >
                <span className="flex items-center gap-2 text-sm font-bold">
                  <Target className="h-4 w-4 text-primary" />
                  תל״א ומסמכים
                </span>
                <span className="text-xs font-normal text-slate-500">תוכניות טיפול וסיכומים קודמים</span>
              </button>
              <button
                type="button"
                aria-pressed={activeTab === "profile"}
                aria-expanded={activeTab === "profile"}
                onClick={() => toggleChildSection("profile")}
                className={`min-h-16 w-full rounded-xl border p-3 text-right transition-colors ${
                  activeTab === "profile" ? "border-primary bg-primary/5 shadow-sm" : "border-slate-200 bg-white hover:border-primary/40"
                }`}
                data-testid="child-section-profile"
              >
                <span className="flex items-center gap-2 text-sm font-bold">
                  <Activity className="h-4 w-4 text-primary" />
                  פרטי מטופל והתקדמות
                </span>
                <span className="text-xs font-normal text-slate-500">פרופיל, מאפיינים והתקדמות שנתית</span>
              </button>
            </div>
          </div>

          {activeTab === "profile" && (
          <div className="outline-none">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 border-none shadow-sm overflow-hidden">
            <div className="h-2 bg-primary" />
            <CardContent className="p-4 md:p-6 lg:p-8">
              <div className="flex flex-col md:flex-row gap-4 md:gap-6 items-start">
                <div className="w-16 h-16 md:w-20 md:h-20 bg-slate-100 rounded-3xl flex items-center justify-center text-xl md:text-2xl font-bold text-primary shrink-0">
                  {child.getInitial()}
                </div>
                <div className="flex-1 space-y-3 md:space-y-4 w-full">
                  <div className="flex flex-col items-start gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                          <h2 className="break-words text-xl font-bold text-slate-900 md:text-2xl">מאפייני הילד/ה</h2>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 md:gap-2">
                    {observationChips.map((chip) => (
                      <span
                        key={`${chip.className}-${chip.label}`}
                        className={`text-[9px] md:text-[10px] px-2 py-1 rounded-full flex items-center gap-1 ${chip.className}`}
                      >
                        <Activity className="w-3 h-3 shrink-0" />
                        {chip.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-3 md:space-y-4">
            <Card className="border-none shadow-sm bg-primary text-white">
              <CardHeader className="pb-2 p-4 md:p-6">
                <CardTitle className="text-xs md:text-sm font-bold flex items-center gap-2">
                  <Target className="w-4 h-4" />
                  התקדמות שנתית
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 md:space-y-4 p-4 md:p-6 pt-0">
                <div className="space-y-2">
                  <div className="flex justify-between text-[10px] md:text-xs"><span>ביצוע מטרות תל"א</span><span>{Math.round(progressPercentage)}%</span></div>
                  <Progress value={progressPercentage} className="h-2 bg-white/20" />
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
          </div>
          )}

          {activeTab === "sessions" && (
          <div className="flex flex-col gap-8 outline-none">
            <div className="space-y-4 md:space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 md:gap-4">
                <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                  <ClipboardList className="text-primary" />
                  תיעוד מפגשים שבועי
                </h2>
                <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center">
                  <div className="relative w-full sm:w-64">
                    <Search className="absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      placeholder="חיפוש בתיעוד..."
                      className="pr-9 h-10 bg-white border-slate-200 rounded-xl text-xs"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                  </div>
                  <Button
                    type="button"
                    className="w-full gap-2 text-xs sm:w-auto"
                    onClick={() => openQuickSession()}
                    data-testid="button-open-child-session-list"
                  >
                    <ClipboardList className="h-4 w-4" />
                    מפגש חדש
                  </Button>
                </div>
              </div>
              {sessionsLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4" aria-label="טוען מפגשים">
                  <Skeleton className="h-20 w-full rounded-xl" />
                  <Skeleton className="h-20 w-full rounded-xl" />
                </div>
              ) : filteredSessions.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
                  {filteredSessions.map((s) => (
                    <Card
                      key={s.id}
                      id={`private-session-${s.id}`}
                      tabIndex={-1}
                      className="border-none shadow-sm group hover:shadow-md transition-all"
                      data-testid={`private-session-${s.id}`}
                    >
                      <CardContent className="p-3 md:p-4">
                        <div className="flex justify-between items-start mb-2">
                          <div className="flex items-center gap-2">
                            <p className="text-[10px] md:text-xs font-bold text-primary">{formatAppDate(s.date)}</p>
                            {s.is_locked && <Lock className="w-3 h-3 text-primary" />}
                          </div>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-11 w-11 md:h-8 md:w-8 text-slate-500 md:text-slate-300 hover:text-primary opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity focus-visible:opacity-100"
                              onClick={() => handleCopySession(s)}
                              title="העתק תיעוד"
                              aria-label="העתק תיעוד"
                            >
                              {copiedSessionId === s.id ? <Check className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3" />}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className={`h-11 w-11 md:h-8 md:w-8 transition-opacity focus-visible:opacity-100 ${s.is_locked ? 'text-primary' : 'text-slate-500 md:text-slate-300 hover:text-primary opacity-100 md:opacity-0 md:group-hover:opacity-100'}`}
                              onClick={() => { if (s.is_locked) { setSelectedSessionId(s.id); void handleToggleSessionLock(s.id); } else { setSelectedSessionId(s.id); setLockSessionDialogOpen(true); } }}
                              title={s.is_locked ? "פתיחת נעילה" : "נעילת מפגש"}
                              aria-label={s.is_locked ? "פתיחת נעילה" : "נעילת מפגש"}
                            >
                              {s.is_locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                            </Button>
                            {!s.is_locked && (
                              <>
                                {searchParams.get("sessionId") === s.id ? (
                                  <SessionDialog
                                    session={s}
                                    childId={child.id}
                                    childName={child.name}
                                    profession={therapist?.profession}
                                    agreedGoals={agreedGoals}
                                    onSuccess={invalidateSessions}
                                    open
                                    onOpenChange={closeLinkedSession}
                                  />
                                ) : (
                                  <SessionDialog session={s} childId={child.id} childName={child.name} profession={therapist?.profession} agreedGoals={agreedGoals} onSuccess={invalidateSessions} />
                                )}
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-11 w-11 md:h-8 md:w-8 text-slate-500 md:text-slate-300 hover:text-red-500 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity focus-visible:opacity-100"
                                  onClick={() => { setSelectedSessionId(s.id); setDeleteSessionDialogOpen(true); }}
                                  title="מחיקת מפגש"
                                  aria-label="מחיקת מפגש"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                        <p className="text-[10px] md:text-xs text-slate-600 line-clamp-3 whitespace-pre-wrap">{formatSessionSummaryForDisplay(s.observations)}</p>
                        {parseWorkedGoalIds(s.observations).length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {parseWorkedGoalIds(s.observations).map((goalId) => {
                              const goal = agreedGoals.find((item) => item.id === goalId);
                              return goal ? (
                                <span key={goalId} className="rounded-full bg-blue-50 px-2 py-1 text-[10px] text-blue-800">
                                  {goal.description}
                                </span>
                              ) : null;
                            })}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  {searchTerm ? "לא נמצאו מפגשים התואמים לחיפוש." : "טרם תועדו מפגשים."}
                </p>
              )}
            </div>
            <div>
              <PreparationWorkspace
                child={child}
                profession={therapist?.profession}
                approvedGoals={worksheetApprovedGoals}
                sessions={sessionsForWorksheet}
                onCompleteProfile={() => launchWizard("profile")}
              />
            </div>
            <section className="space-y-3 md:space-y-4">
              <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                <TrendingUp className="text-primary" />
                מגמות התקדמות
              </h2>
              {sessionsLoading ? (
                <Skeleton className="h-32 w-full rounded-xl" />
              ) : sessions.length === 0 ? (
                <p className="text-sm text-slate-500">הגרף יופיע אחרי המפגש הראשון.</p>
              ) : (
                <Card className="border-none shadow-sm bg-white">
                  <CardContent className="p-4 md:p-6">
                    <React.Suspense fallback={<Skeleton className="h-[280px] md:h-[350px] w-full rounded-2xl animate-pulse" />}>
                      <SessionProgressChart sessions={sessions} />
                    </React.Suspense>
                  </CardContent>
                </Card>
              )}
            </section>
            <ClinicalInsights sessions={sessions} />
            <GoalSessionProgress goals={agreedGoals} sessions={sessions} mode="private" />

            <section className="space-y-4">
              <h2 className="text-xl font-bold flex items-center gap-2">
                <Target className="text-primary" />
                מעקב מטרות תל"א
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {yearlyGoals.length > 0 ? (
                  yearlyGoals.map((goal) => (
                    <Card key={goal.id} className="border-none shadow-sm hover:shadow-md transition-all">
                      <CardContent className="flex items-center justify-between gap-3 p-4">
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <button onClick={() => updateGoalStatus(goal.id, goal.status === 'achieved' ? 'in_progress' : 'achieved')} className={`shrink-0 transition-colors ${goal.status === 'achieved' ? 'text-green-500' : 'text-slate-300 hover:text-primary'}`}>
                            {goal.status === 'achieved' ? <CheckCircle2 className="w-6 h-6" /> : <Circle className="w-6 h-6" />}
                          </button>
                          <p className={`min-w-0 flex-1 break-words text-sm font-medium ${goal.status === 'achieved' ? 'text-slate-400 line-through' : 'text-slate-700'}`}>{goal.description}</p>
                        </div>
                      </CardContent>
                    </Card>
                  ))
                ) : (
                  <p className="col-span-full text-sm text-slate-500">טרם הוגדרו מטרות שנתיות.</p>
                )}
              </div>
            </section>

          </div>
          )}

          {activeTab === "iep_summaries" && (
          <div className="space-y-6 outline-none">
            <PrivateSharedPlansPanel
              childId={child.id}
              childName={child.name}
              therapistProfession={therapist?.profession}
            />
            <section className="space-y-3">
              <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                <Target className="text-primary" />
                פעולות מקצועיות
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Button
                  variant="outline"
                  className="h-auto py-4 px-4 rounded-2xl justify-start gap-3 border-pink-200 text-pink-700 bg-pink-50/40"
                  disabled={creatingKind !== null}
                  onClick={() => startOneClick('parent_snapshot')}
                >
                  {creatingKind === 'parent_snapshot' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Heart className="w-4 h-4" />}
                  <span className="text-right">
                    <span className="block text-sm font-bold">עדכון להורים</span>
                    <span className="block text-[11px] font-normal text-pink-600/80">נוצר בעברית נעימה מנתוני הטיפול</span>
                  </span>
                </Button>
                <Button
                  variant="outline"
                  className="h-auto py-4 px-4 rounded-2xl justify-start gap-3 border-primary text-primary"
                  disabled={creatingKind !== null}
                  onClick={() => startOneClick('summary')}
                >
                  {creatingKind === 'summary' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
                  <span className="text-right">
                    <span className="block text-sm font-bold">סיכום טיפול</span>
                    <span className="block text-[11px] font-normal text-primary/70">נשמר כקובץ Word להורדה</span>
                  </span>
                </Button>
                {existingIep ? (
                  <div className="flex flex-col gap-2">
                    <Button variant="secondary" className="h-10 rounded-2xl gap-2" onClick={() => launchWizard(priorGoals.length > 0 ? 'generate' : 'goals')}>
                      <Target className="w-4 h-4" />
                      תל"א חדש
                    </Button>
                    <p className="text-[11px] text-amber-800 leading-snug px-1">
                      כבר קיימת תל"א. להחלפה יש לאשר ולשלוח באשף.
                    </p>
                    <Button variant="default" className="h-10 rounded-2xl gap-2" disabled={openingIepDocx} onClick={async () => {
                      if (!existingIep || openingIepDocx) return;
                      setOpeningIepDocx(true);
                      try {
                        await openReportDocx(existingIep.id);
                      } finally {
                        setOpeningIepDocx(false);
                      }
                    }}>
                      {openingIepDocx ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
                      צפייה בתל"א
                    </Button>
                  </div>
                ) : (
                  <Button variant="default" className="h-auto py-4 px-4 rounded-2xl justify-start gap-3" onClick={() => {
                    if (!isProfileComplete) launchWizard('profile');
                    else if (priorGoals.length > 0) launchWizard('generate');
                    else launchWizard('goals');
                  }}>
                    <BrainCircuit className="w-4 h-4" />
                    <span className="text-right">
                      <span className="block text-sm font-bold">הקמת תל"א</span>
                      <span className="block text-[11px] font-normal text-primary-foreground/80">לפי ההנחיות המקצועיות</span>
                    </span>
                  </Button>
                )}
              </div>
            </section>

            {existingIep && (
              <section className="space-y-3">
                <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                  <ClipboardList className="text-primary" />
                  תל"א
                </h2>
                <AIReportCard
                  report={existingIep}
                  child={{
                    name: child.name,
                    age: child.age,
                    diagnosis: child.diagnosis,
                  }}
                  delivery={deliveriesByReportId.get(existingIep.id)}
                  onRetryDelivery={handleRetryDelivery}
                  canShare={user?.id === existingIep.therapist_id && existingIep.type !== "alert"}
                  defaultExpanded
                />
              </section>
            )}

            {(iepHistory.some((report) => report.id !== existingIep?.id) || summaryReports.length > 0) && (
              <section className="space-y-3">
                <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                  <FileDown className="text-primary" />
                  מסמכים קודמים
                </h2>
                <div className="space-y-2">
                  {iepHistory.filter((report) => report.id !== existingIep?.id).map((report) => (
                    <AIReportCard
                      key={report.id}
                      report={report}
                      compact
                      child={{
                        name: child.name,
                        age: child.age,
                        diagnosis: child.diagnosis,
                      }}
                      delivery={deliveriesByReportId.get(report.id)}
                      onRetryDelivery={handleRetryDelivery}
                      canShare={user?.id === report.therapist_id && report.type !== "alert"}
                      defaultExpanded={searchParams.get("report") === report.id}
                    />
                  ))}
                  {summaryReports.map((report, index) => (
                    <AIReportCard
                      key={report.id}
                      report={report}
                      compact
                      child={{
                        name: child.name,
                        age: child.age,
                        diagnosis: child.diagnosis,
                      }}
                      delivery={deliveriesByReportId.get(report.id)}
                      onRetryDelivery={handleRetryDelivery}
                      canShare={user?.id === report.therapist_id && report.type !== "alert"}
                      defaultExpanded={
                        searchParams.get("report") === report.id ||
                        (searchParams.get("report") === "1" && index === 0)
                      }
                    />
                  ))}
                </div>
              </section>
            )}

            <section className="space-y-3 md:space-y-4">
              <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                <Sparkles className="text-primary" />
                עוזר מקצועי
              </h2>
              <AIAgentPanel
                childId={child.id}
                childName={child.name}
                profession={therapist?.profession}
                gender={child.gender}
                reportShareAuthorId={user?.id}
                child={{
                  name: child.name,
                  age: child.age,
                  diagnosis: child.diagnosis,
                }}
              />
            </section>
          </div>
          )}
        </div>



        <AlertDialog open={lockSessionDialogOpen} onOpenChange={setLockSessionDialogOpen}>
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-right">נעילת תיעוד מפגש</AlertDialogTitle>
              <AlertDialogDescription className="text-right">האם אתה בטוח שברצונך לנעול תיעוד מפגש זה?</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-row-reverse gap-2">
              <AlertDialogAction onClick={() => void handleToggleSessionLock()} className="bg-primary">נעל מפגש</AlertDialogAction>
              <AlertDialogCancel onClick={() => setSelectedSessionId(null)}>ביטול</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={deleteSessionDialogOpen} onOpenChange={setDeleteSessionDialogOpen}>
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader>
              <AlertDialogTitle>מחיקת מפגש</AlertDialogTitle>
              <AlertDialogDescription>
                האם אתה בטוח שברצונך למחוק מפגש זה? פעולה זו אינה הפיכה.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-row-reverse sm:space-x-reverse space-x-2">
              <AlertDialogCancel>ביטול</AlertDialogCancel>
              <AlertDialogAction onClick={handleDeleteSession} disabled={deletingSession} className="bg-red-500 hover:bg-red-600">
                {deletingSession ? "מוחק..." : "מחק"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <OnboardingWizard
          open={wizardOpen}
          onOpenChange={setWizardOpen}
          child={child}
          profession={therapist?.profession}
          startStep={wizardStartStep}
          priorGoals={priorGoals}
          renewal={!!existingIep}
          onComplete={() => {
            queryClient.invalidateQueries({ queryKey: ["child", id] });
            queryClient.invalidateQueries({ queryKey: ["reports", id] });
            invalidateDeliveries();
          }}
        />
        <SessionDialog
          childId={child.id}
          childName={child.name}
          profession={therapist?.profession}
          agreedGoals={reportsLoading ? undefined : agreedGoals}
          onSuccess={invalidateSessions}
          open={quickSessionOpen}
          onOpenChange={(nextOpen) => {
            setQuickSessionOpen(nextOpen);
            if (!nextOpen) {
              setQuickSessionGoal(null);
              setSessionPrefill(null);
            }
          }}
          defaultDate={sessionPrefill?.date}
          defaultTime={sessionPrefill?.time}
          calendarEventId={sessionPrefill?.calendarEventId}
          initialSelectedGoalId={quickSessionGoal?.id}
          initialGoalStatus={quickSessionGoal ? agreedGoalStatuses[quickSessionGoal.id] : undefined}
          lastSessionContext={lastSessionContext}
        />
        <div
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(15,23,42,0.12)] backdrop-blur md:hidden"
          dir="rtl"
          data-testid="child-mobile-sticky-session-bar"
        >
          <Button
            type="button"
            className="h-12 w-full gap-2 rounded-xl text-base font-bold shadow-sm"
            onClick={() => openQuickSession()}
            aria-label="פתח תיעוד מפגש מהיר"
            data-testid="button-mobile-quick-session"
          >
            <Plus className="h-5 w-5" />
            תיעוד מפגש מהיר
          </Button>
        </div>
      </div>
  );
};

export default ChildProfile;