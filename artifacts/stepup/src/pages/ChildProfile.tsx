/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { downloadChildDossier } from '@/utils/iepDocx';
import { DocxPreviewDialog } from '@/components/DocxPreviewDialog';
import type { DocxPreviewDocument } from '@/lib/docx-preview';
import { showError, showSuccess } from '@/utils/toast';
import { formatAppDate } from '@/lib/utils';
import { isArchivedIepReport } from '@/lib/status-labels';
import {
  userFacingGenerationMessage,
  BACKGROUND_GENERATION_MESSAGE,
} from '@/lib/generation-alerts';
import SessionDialog from '@/components/SessionDialog';
import AddEventDialog from '@/components/AddEventDialog';
import EditChildDialog from '@/components/EditChildDialog';
import InitialObservationDialog from '@/components/InitialObservationDialog';
import { AgreedGoalsSummary } from '@/components/AgreedGoalsSummary';
import { ChildIdentityBar } from '@/components/ChildIdentityBar';
import { GoalSessionProgress } from '@/components/GoalSessionProgress';
import { getPrivateLastSessionGoalContext, latestGoalPracticeDates, latestGoalStatuses } from '@/lib/session-loop';
import { normalizeAgreedGoals, type AgreedGoal } from '@/lib/agreed-goals';
import { resolveWorksheetProfession } from '@workspace/stepup-catalog/worksheet-professions';
import { isWorksheetProfileComplete } from '@/lib/worksheet-recommendation';
import AdaptiveSessionLogWorkspace from '@/components/AdaptiveSessionLogWorkspace';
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
import { AnnualWorkPlanWorkspace } from '@/components/AnnualWorkPlanWorkspace';
import { normalizeDiagnosisForDisplay } from '@/utils/diagnosis';
import { deleteUnlockedChildSession } from '@/utils/delete-child-session';
import { PrivateSharedPlansPanel } from "@/components/PrivateSharedPlansPanel";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ChildProfileTabSwitcher } from "@/components/child-profile/ChildProfileTabSwitcher";
import { HomePracticeWeeklySummary } from "@/components/HomePracticeWeeklySummary";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Settings2 } from "lucide-react";
import { ClinicalWorkDisclaimer } from "@/components/ClinicalWorkDisclaimer";
import { invokeApi } from "@/lib/apiClient";
import { getEducationalSetting, type EducationalSettingType } from "@workspace/stepup-catalog/educational-settings";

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
    : requestedSection === "iep_summaries" || requestedSection === "documents"
      ? "documents"
      : requestedSection === "annual_plan" || requestedSection === "profile" || requestedSection === "programs"
        ? "programs"
        : "sessions";
  const [activeTab, setActiveTab] = useState(searchParams.get("report") ? "documents" : initialSection);
  const [programTab, setProgramTab] = useState(searchParams.get("program") || "active");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [planContext, setPlanContext] = useState({ schoolYear: "", settingLabel: "", periodLabel: "" });
  const handlePlanContextChange = React.useCallback((context: { schoolYear: string; settingLabel: string; periodLabel: string }) => {
    setPlanContext(context);
  }, []);
  const [documentFilter, setDocumentFilter] = useState("all");
  const [quickFabVisible, setQuickFabVisible] = useState(true);
  const reportsEnabled = true;
  const { reports, loading: reportsLoading, unreadInsights = [] } = useAIReports(id, reportsEnabled);
  const contextSchoolYear = React.useMemo(() => {
    const now = new Date();
    const start = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
    return `${start}-${start + 1}`;
  }, []);
  const { data: savedPlanSettings } = useQuery({
    queryKey: ["private-plan-settings-context", id],
    queryFn: async () => {
      const result = await invokeApi("private-plans/settings", {}, {
        method: "GET",
        query: { childId: id },
        cache: "no-store",
      });
      if (result.error) throw result.error;
      const payload = result.data as { settings?: Array<{ school_year: string; setting_type: EducationalSettingType }> } | null;
      return payload?.settings ?? [];
    },
    enabled: Boolean(id && user),
    staleTime: 60_000,
  });
  const currentPlanSetting = savedPlanSettings?.find((setting) => setting.school_year === contextSchoolYear);
  const { data: deliveries = [] } = useQuery({
    queryKey: ["document-deliveries", id],
    queryFn: () => listDocumentDeliveries(id!),
    enabled: Boolean(id && user && activeTab === 'documents'),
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
    () => getPrivateLastSessionGoalContext(agreedGoals, sessions),
    [agreedGoals, sessions],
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
  const [exportingDossier, setExportingDossier] = useState(false);
  const [docxPreviewDocument, setDocxPreviewDocument] = useState<DocxPreviewDocument | null>(null);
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
    if (searchParams.get("report") || ["iep_summaries", "documents"].includes(searchParams.get("section") || "")) {
      setActiveTab("documents");
    } else if (searchParams.get("sessionId")) {
      setActiveTab("sessions");
    } else if (["profile", "annual_plan", "programs"].includes(searchParams.get("section") || "")) {
      setActiveTab("programs");
      if (["profile", "annual_plan"].includes(searchParams.get("section") || "") || searchParams.get("program") === "annual") setProgramTab("annual");
      else if (searchParams.get("program") === "ecological") setProgramTab("ecological");
      else if (searchParams.get("program") === "active") setProgramTab("active");
    } else if (searchParams.get("section") === "sessions") {
      setActiveTab("sessions");
    }
  }, [searchParams]);

  useEffect(() => {
    const reportId = searchParams.get("report");
    if (!reportId || !existingIep || (reportId !== existingIep.id && reportId !== "1")) return;
    setActiveTab("programs");
    setProgramTab("active");
    const params = new URLSearchParams(searchParams);
    params.delete("report");
    params.set("section", "programs");
    params.set("program", "active");
    setSearchParams(params, { replace: true });
  }, [existingIep?.id, searchParams, setSearchParams]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") {
      setQuickFabVisible(true);
      return;
    }
    const observedElements = new WeakSet<Element>();
    const intersection = new IntersectionObserver(([entry]) => {
      setQuickFabVisible(!entry.isIntersecting);
    }, { threshold: 0.08 });
    const attachForm = () => {
      const form = document.querySelector('[data-testid="form-record-adaptive-step"]');
      if (form && !observedElements.has(form)) {
        observedElements.add(form);
        intersection.observe(form);
      }
    };
    const mutation = new MutationObserver(attachForm);
    mutation.observe(document.body, { subtree: true, childList: true });
    attachForm();
    return () => { mutation.disconnect(); intersection.disconnect(); };
  }, [activeTab, programTab]);

  useEffect(() => {
    const update = () => {
      const overlayOpen = Boolean(document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'));
      if (overlayOpen) setQuickFabVisible(false);
      else if (!document.querySelector('[data-testid="form-record-adaptive-step"]')) setQuickFabVisible(true);
    };
    const observer = new MutationObserver(update);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state"] });
    update();
    return () => observer.disconnect();
  }, []);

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
    setActiveTab('documents');
    try {
      const { error } = await startOneClickReport({
        type,
        childId: child.id,
        profession: therapist?.profession,
      });
      if (error) throw error;
      showSuccess(type === 'parent_snapshot'
        ? BACKGROUND_GENERATION_MESSAGE
        : `${BACKGROUND_GENERATION_MESSAGE} קובץ Word יישמר גם באזור המסמכים.`);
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
    setActiveTab('documents');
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
  const openQuickSession = (goal?: AgreedGoal) => {
    setQuickSessionGoal(goal || null);
    setActiveTab("sessions");
    setQuickSessionOpen(true);
  };
  const iepHistory = reports.filter(r => r.type === 'iep' || r.type === 'iep_archive' || isArchivedIepReport(r));
  const summaryReports = reports.filter((r) => (r.type === 'progress' || r.type === 'summary') && !isArchivedIepReport(r));
  const priorDocumentReports = [...iepHistory.filter((report) => report.id !== existingIep?.id), ...summaryReports];
  const visibleDocumentReports = priorDocumentReports.filter((report) => {
    if (documentFilter === "iep") return report.type === "iep" || report.type === "iep_archive" || isArchivedIepReport(report);
    if (documentFilter === "summary") return report.type === "progress" && (report.content as Record<string, unknown> | null)?.kind !== "parent_snapshot" || report.type === "summary";
    if (documentFilter === "parent") return (report.content as Record<string, unknown> | null)?.kind === "parent_snapshot";
    return true;
  });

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

        <div className="-mx-1 space-y-2 px-1 py-2" data-testid="private-child-context-strip">
          <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-[#dce7e1] bg-white px-3 py-2 shadow-sm">
            <button type="button" onClick={() => setSettingsOpen(true)} className="flex min-h-10 min-w-0 items-center gap-2 text-right" data-testid="button-open-private-settings">
              <Settings2 className="h-4 w-4 shrink-0 text-[#54756a]" />
              <span className="min-w-0">
                <span className="block truncate text-xs font-bold text-slate-800" data-testid="private-profile-framework-year">
                  {planContext.schoolYear
                    ? `${planContext.settingLabel} · ${planContext.schoolYear}`
                    : currentPlanSetting
                      ? `${getEducationalSetting(currentPlanSetting.setting_type)?.label || "מסגרת חינוכית"} · ${contextSchoolYear}`
                      : savedPlanSettings
                        ? `לא הוגדרה מסגרת · ${contextSchoolYear}`
                        : `מסגרת חינוכית · ${contextSchoolYear}`}
                </span>
                <span className="block truncate text-[11px] text-slate-500">{planContext.schoolYear ? planContext.periodLabel : "המסגרת לשנה הנוכחית"}</span>
              </span>
            </button>
            <button type="button" onClick={() => setAssistantOpen(true)} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-[#d7e5df] bg-[#f1f7f4] px-3 text-xs font-bold text-[#315c50]" data-testid="button-open-professional-assistant">
              <Sparkles className="h-4 w-4" />עוזר מקצועי
              {unreadInsights.length > 0 && <span className="rounded-full bg-[#315c50] px-1.5 py-0.5 text-[10px] text-white" data-testid="badge-unread-insights">{unreadInsights.length}</span>}
            </button>
          </div>
        </div>

        <Card className="border-none shadow-sm" data-testid="child-profile-actions">
          <CardContent className="space-y-3 p-3 md:p-4">
            <h2 className="sr-only">פעולות בתיק</h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <EditChildDialog
                child={child}
                onSuccess={invalidateChild}
                therapistProfession={therapist?.profession}
                trigger={
                  <Button variant="outline" className="min-h-11 w-full whitespace-normal px-3">
                    עריכת פרטי מטופל
                  </Button>
                }
              />
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full whitespace-normal px-3"
                disabled={exportingDossier}
                onClick={async () => {
                  if (exportingDossier) return;
                  setExportingDossier(true);
                  try {
                    const preview = await downloadChildDossier(child.id, child.name);
                    if (preview) setDocxPreviewDocument(preview);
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
            <details className="rounded-xl border border-slate-200 bg-slate-50/70 px-3" data-testid="child-profile-more-actions">
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-slate-700">
                פעולות נוספות
                <span className="text-[11px] font-normal text-slate-500">יומן, תצפיות, שיתוף ושיחת הורים</span>
              </summary>
              <div className="grid grid-cols-1 gap-2 pb-3 sm:grid-cols-2 lg:grid-cols-4">
                {user?.id === child.therapistId ? (
                  <AddEventDialog
                    children={[child]}
                    initialChildId={child.id}
                    initialChildType="private"
                    onSuccess={() => void queryClient.invalidateQueries({ queryKey: ["calendar_events"] })}
                    trigger={
                      <Button type="button" variant="outline" className="min-h-11 w-full whitespace-normal px-3" data-testid="button-add-child-calendar-event">
                        <CalendarPlus className="h-4 w-4 shrink-0" />
                        הוספה ליומן
                      </Button>
                    }
                  />
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 w-full whitespace-normal px-3"
                    disabled
                    title="רק בעל/ת התיק יכול/ה לשייך את הילד/ה ליומן הפרטי"
                    data-testid="button-add-child-calendar-event-disabled"
                  >
                    <CalendarPlus className="h-4 w-4 shrink-0" />
                    אין הרשאת יומן
                  </Button>
                )}
                <InitialObservationDialog
                  child={child}
                  agreedGoals={reportsLoading ? undefined : agreedGoals}
                  onSuccess={invalidateChild}
                  trigger={
                    <Button variant="outline" className="min-h-11 w-full whitespace-normal px-3">
                      תצפיות
                    </Button>
                  }
                />
                <ParentConversationDialog
                  child={child}
                  onSuccess={invalidateChild}
                  trigger={
                    <Button variant="outline" className="min-h-11 w-full whitespace-normal px-3">
                      שיחת הורים
                    </Button>
                  }
                />
                {user?.id === child.therapistId && (
                  <CollaboratorsDialog
                    childId={id}
                    childName={child.name}
                    reportId={existingIep?.id}
                    reportTitle={existingIep?.title}
                  />
                )}
              </div>
            </details>
          </CardContent>
        </Card>

        <details className="rounded-xl border border-slate-200 bg-white px-3 shadow-sm" data-testid="child-goals-disclosure">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-semibold text-slate-800">
            מטרות מאושרות
            <span className="text-xs font-normal text-slate-500">
              {reportsLoading ? "טוען…" : `${agreedGoals.length} מטרות`}
            </span>
          </summary>
          <div className="pb-3">
            <AgreedGoalsSummary
              goals={agreedGoals}
              loading={reportsLoading}
              privateMode
              goalStatuses={agreedGoalStatuses}
              lastPracticedAt={lastPracticedAt}
              onQuickRecordGoal={openQuickSession}
            />
          </div>
        </details>

        {user?.id === child.therapistId && <HomePracticeWeeklySummary childId={child.id} />}

        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          dir="rtl"
          className="w-full min-w-0 space-y-4 pb-24 md:pb-0"
          data-testid="private-child-record-tabs"
        >
          <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-30 -mx-1 w-full min-w-0 rounded-xl bg-[#f5f8f6]/95 px-1 py-2 shadow-sm backdrop-blur-sm xl:top-0" data-testid="child-section-picker-container">
            <ChildProfileTabSwitcher
              ariaLabel="בחירת תוכן בתיק"
              testId="child-section-picker"
              layout="single-row"
              activeTab={activeTab}
              onSelect={setActiveTab}
              items={[
                { id: "sessions", label: "מפגשים", icon: <ClipboardList className="h-4 w-4" />, testId: "child-section-sessions" },
                { id: "programs", label: "תוכניות", icon: <Target className="h-4 w-4" />, testId: "child-section-programs" },
                { id: "documents", label: "מסמכים", icon: <FileDown className="h-4 w-4" />, testId: "child-section-documents" },
              ]}
            />
          </div>

          <TabsContent value="sessions" className="mt-0 outline-none">
          <div className="flex flex-col gap-8 outline-none" data-testid="private-sessions-tab">
            {child.therapistId === user?.id && <AdaptiveSessionLogWorkspace
              scope="private"
              childId={child.id}
              childName={child.name}
              profession={therapist?.profession || ""}
              approvedGoals={agreedGoals.map((goal) => ({ id: goal.id, description: goal.description, category: goal.category }))}
              worksheetAge={typeof child.age === "number" ? child.age : undefined}
              worksheetProfileComplete={isWorksheetProfileComplete(child)}
            />}
            <div className="space-y-4 md:space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 md:gap-4">
                <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                  <ClipboardList className="text-primary" />
                  תיעוד מפגשים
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
            {!sessionsLoading && sessions.length >= 2 && (
              <section className="space-y-3 md:space-y-4" data-testid="session-progress-section">
                <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                  <TrendingUp className="text-primary" />
                  מגמות התקדמות
                </h2>
                <Card className="border-none shadow-sm bg-white">
                  <CardContent className="p-4 md:p-6">
                    <React.Suspense fallback={<Skeleton className="h-[280px] md:h-[350px] w-full rounded-2xl animate-pulse" />}>
                      <SessionProgressChart sessions={sessions} />
                    </React.Suspense>
                  </CardContent>
                </Card>
              </section>
            )}
            <ClinicalInsights sessions={sessions} />
            {agreedGoals.length > 0 && sessions.length > 0 && (
              <details className="rounded-xl border border-slate-200 bg-white px-3 shadow-sm" data-testid="goal-session-progress-disclosure">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-700">
                  התקדמות מטרות מתוך מפגשים
                </summary>
                <div className="pb-3">
                  <GoalSessionProgress goals={agreedGoals} sessions={sessions} mode="private" />
                </div>
              </details>
            )}

            {yearlyGoals.length > 0 && (
              <details className="rounded-xl border border-slate-200 bg-white px-3 shadow-sm" data-testid="annual-goal-status-disclosure">
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-semibold text-slate-700">
                  ניהול סטטוס מטרות שנתיות
                  <span className="text-xs font-normal text-slate-500">{yearlyGoals.length} מטרות</span>
                </summary>
                <div className="grid grid-cols-1 gap-2 pb-3 md:grid-cols-2">
                  {yearlyGoals.map((goal) => (
                    <article key={goal.id} className="flex min-w-0 items-center gap-3 rounded-lg bg-slate-50 p-3">
                      <button
                        type="button"
                        aria-label={`${goal.status === "achieved" ? "סמן בתהליך" : "סמן כהושגה"}: ${goal.description}`}
                        onClick={() => updateGoalStatus(goal.id, goal.status === "achieved" ? "in_progress" : "achieved")}
                        className={`shrink-0 transition-colors ${goal.status === "achieved" ? "text-green-600" : "text-slate-400 hover:text-primary"}`}
                      >
                        {goal.status === "achieved" ? <CheckCircle2 className="h-6 w-6" /> : <Circle className="h-6 w-6" />}
                      </button>
                      <p className={`min-w-0 flex-1 break-words text-sm font-medium ${goal.status === "achieved" ? "text-slate-400 line-through" : "text-slate-700"}`}>{goal.description}</p>
                    </article>
                  ))}
                </div>
              </details>
            )}

          </div>
          </TabsContent>

          <TabsContent value="programs" className="mt-0 outline-none">
            <div className="space-y-4 outline-none" data-testid="private-programs-tab">
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-white p-1" role="tablist" aria-label="בחירת תוכנית">
                {[
                  { id: "active", label: "תל״א פעילה" },
                  { id: "annual", label: "תוכנית שנתית" },
                  { id: "ecological", label: "תל״א אקולוגית" },
                ].map((item) => <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={programTab === item.id}
                  onClick={() => {
                    setProgramTab(item.id);
                    const params = new URLSearchParams(searchParams);
                    params.set("section", "programs");
                    params.set("program", item.id);
                    setSearchParams(params, { replace: true });
                  }}
                  className={`min-h-11 rounded-lg px-1 text-xs font-semibold sm:text-sm ${programTab === item.id ? "bg-[#e8f1ed] text-[#315c50] shadow-sm" : "text-slate-600 hover:bg-slate-50"}`}
                  data-testid={`program-tab-${item.id}`}
                >{item.label}</button>)}
              </div>
              {programTab === "active" && (
                <section className="space-y-3" data-testid="private-active-iep-program">
                  <h2 className="text-lg font-bold">תל״א פעילה</h2>
                  {existingIep ? <AIReportCard
                    report={existingIep}
                    child={{ name: child.name, age: child.age, diagnosis: child.diagnosis }}
                    delivery={deliveriesByReportId.get(existingIep.id)}
                    onRetryDelivery={handleRetryDelivery}
                    canShare={user?.id === existingIep.therapist_id && existingIep.type !== "alert"}
                    hideClinicalDisclaimer
                    compactPrivateActions
                    defaultExpanded
                  /> : <p className="rounded-xl border border-dashed bg-white p-5 text-sm text-slate-600">עדיין לא נוצרה תל״א פעילה. אפשר להתחיל מתוך פעולות מקצועיות במסמכים.</p>}
                </section>
              )}
              {programTab === "annual" && (child.therapistId === user?.id ? <AnnualWorkPlanWorkspace
                scope="private"
                childId={child.id}
                childName={child.name}
                profession={therapist?.profession}
                approvedGoals={agreedGoals.map((goal) => ({ id: goal.id, description: goal.description, category: goal.category }))}
                ageBand={child.getAgeDisplay()}
                onCompleteProfile={() => launchWizard("profile")}
              /> : <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900" role="status">התוכנית השנתית זמינה לבעל/ת התיק בלבד. פרטי הילד ניתנים לעריכה דרך הכפתור בכותרת התיק.</p>)}
              {programTab === "ecological" && child.therapistId === user?.id && (
                <Card className="border-teal-200 bg-teal-50/40">
                  <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div><h3 className="font-semibold text-slate-900">תל״א אקולוגית פרטית</h3><p className="mt-1 text-sm text-slate-600">תצפיות נפרדות לפי מקצוע ותוכנית שבעל/ת התיק מרכיב/ה.</p></div>
                    <Button type="button" variant="outline" onClick={() => navigate(`/private-ecological/${encodeURIComponent(child.id)}?from=child`)} data-testid="button-open-private-ecological">פתיחת התל״א האקולוגית</Button>
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>

          <TabsContent value="documents" className="mt-0 outline-none">
          <div className="space-y-6 outline-none">
            <section className="space-y-3">
              <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                <Target className="text-primary" />
                פעולות מקצועיות
              </h2>
              <div id="professional-document-actions" className="grid grid-cols-2 gap-2 sm:gap-3" data-testid="professional-document-actions">
                <Button
                  variant="outline"
                  className="h-auto py-4 px-4 rounded-2xl justify-start gap-3 border-pink-200 text-pink-700 bg-pink-50/40"
                  disabled={creatingKind !== null}
                  onClick={() => startOneClick('parent_snapshot')}
                  data-testid="button-create-parent-update"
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
                  data-testid="button-create-treatment-summary"
                >
                  {creatingKind === 'summary' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
                  <span className="text-right">
                    <span className="block text-sm font-bold">סיכום טיפול</span>
                    <span className="block text-[11px] font-normal text-primary/70">נשמר כקובץ Word להורדה</span>
                  </span>
                </Button>
                <div className="flex flex-col gap-1">
                  <Button variant="secondary" className="min-h-11 h-auto rounded-2xl gap-2" onClick={() => {
                    if (!isProfileComplete) launchWizard("profile");
                    else if (priorGoals.length > 0) launchWizard("generate");
                    else launchWizard("goals");
                  }} data-testid="button-create-new-iep">
                    <BrainCircuit className="w-4 h-4" />
                    תל״א חדש
                  </Button>
                  {existingIep && <p className="px-1 text-[10px] leading-4 text-slate-500">החלפת תל״א תתבצע באישור באשף.</p>}
                </div>
                <Button
                  variant={existingIep ? "default" : "outline"}
                  className="min-h-11 h-auto rounded-2xl gap-2"
                  disabled={!existingIep}
                  onClick={() => {
                    if (!existingIep) return;
                    setProgramTab("active");
                    setActiveTab("programs");
                    const params = new URLSearchParams(searchParams);
                    params.delete("report");
                    params.set("section", "programs");
                    params.set("program", "active");
                    setSearchParams(params, { replace: true });
                  }}
                  data-testid="button-view-active-iep"
                  aria-label={existingIep ? "צפייה בתל״א" : "אין תל״א פעילה לצפייה"}
                >
                  <Eye className="w-4 h-4" />
                  צפייה בתל״א
                </Button>
              </div>
            </section>

              <section className="space-y-3" data-testid="historical-documents-section">
                <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                  <FileDown className="text-primary" />
                  מסמכים קודמים
                </h2>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="סינון מסמכים קודמים" data-testid="document-filters">
                  {[
                    { id: "all", label: "הכל" },
                    { id: "iep", label: "תל״א" },
                    { id: "summary", label: "סיכום טיפול" },
                    { id: "parent", label: "עדכון להורים" },
                  ].map((filter) => <button key={filter.id} type="button" aria-pressed={documentFilter === filter.id} onClick={() => setDocumentFilter(filter.id)} className={`min-h-10 rounded-full border px-3 text-xs font-semibold ${documentFilter === filter.id ? "border-[#628879] bg-[#eaf3ee] text-[#315c50]" : "border-slate-200 bg-white text-slate-600"}`} data-testid={`document-filter-${filter.id}`}>{filter.label}</button>)}
                </div>
                <div className="space-y-2">
                  {visibleDocumentReports.map((report, index) => (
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
                      hideClinicalDisclaimer
                      compactPrivateActions
                      defaultExpanded={
                        searchParams.get("report") === report.id ||
                        (searchParams.get("report") === "1" && index === 0)
                      }
                    />
                  ))}
                  {visibleDocumentReports.length === 0 && <p className="rounded-xl border border-dashed bg-white p-4 text-sm text-slate-500" data-testid="documents-filter-empty">אין מסמכים מהסוג הזה.</p>}
                </div>
              </section>
          </div>
          </TabsContent>
        </Tabs>

        <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
          <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto rounded-t-2xl border-[#dce7e1] bg-[#f7faf8] p-4 sm:p-6" data-testid="private-profile-settings-sheet">
            <SheetHeader className="mb-4 text-right">
              <SheetTitle>מסגרת ותוכניות משותפות</SheetTitle>
              <SheetDescription>שנת לימודים, תקופה והגדרות המסגרת נשמרות בנפרד לכל ילד/ה.</SheetDescription>
            </SheetHeader>
            <PrivateSharedPlansPanel childId={child.id} childName={child.name} therapistProfession={therapist?.profession} onContextChange={handlePlanContextChange} />
          </SheetContent>
        </Sheet>
        <Sheet open={assistantOpen} onOpenChange={setAssistantOpen}>
          <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto rounded-t-2xl bg-[#f7faf8] p-4 sm:p-6" data-testid="professional-assistant-sheet">
            <SheetHeader className="mb-4 text-right"><SheetTitle>עוזר מקצועי</SheetTitle><SheetDescription>תובנות והמסמכים שנוצרו בתיק. כל הצעה נבחנת לפי שיקול הדעת המקצועי.</SheetDescription></SheetHeader>
            <AIAgentPanel childId={child.id} childName={child.name} profession={therapist?.profession} gender={child.gender} reportShareAuthorId={user?.id} child={{ name: child.name, age: child.age, diagnosis: child.diagnosis }} hideClinicalDisclaimer compactPrivateActions />
          </SheetContent>
        </Sheet>
        <ClinicalWorkDisclaimer className="border-transparent bg-transparent px-1 py-1 text-[10px] leading-5 text-slate-500" />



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
        {quickFabVisible && !quickSessionOpen && !wizardOpen && !settingsOpen && !assistantOpen && !lockSessionDialogOpen && !deleteSessionDialogOpen && !docxPreviewDocument && activeTab !== "programs" && (
          <Button
            type="button"
            className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 z-40 min-h-11 rounded-full bg-[#315c50] px-4 text-sm font-bold text-white shadow-lg md:hidden"
            onClick={() => {
              if (activeTab === "sessions") openQuickSession();
              else document.getElementById("professional-document-actions")?.scrollIntoView({ behavior: "smooth", block: "center" });
            }}
            aria-label={activeTab === "sessions" ? "פתיחת תיעוד מפגש" : "מעבר להפקת מסמך"}
            data-testid="button-context-mobile-fab"
          >
            <Plus className="ml-1 h-4 w-4" />
            {activeTab === "sessions" ? "תיעוד מפגש" : "הפקת מסמך"}
          </Button>
        )}
        <DocxPreviewDialog
          document={docxPreviewDocument}
          onClose={() => setDocxPreviewDocument(null)}
        />
      </div>
  );
};

export default ChildProfile;