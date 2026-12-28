/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect, useRef } from 'react';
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
  Lightbulb,
  Loader2,
  Plus,
  MoreHorizontal,
  ChevronDown,
  Pencil,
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
import { GoalSessionProgress } from '@/components/GoalSessionProgress';
import {
  countDocumentedSessions,
  getPrivateLastSessionGoalContext,
  latestGoalPracticeDates,
  latestGoalStatuses,
  toEditableGoalStatus,
  type AdaptiveGoalSessionEvidence,
} from '@/lib/session-loop';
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
import { invalidateCalendarQueries } from "@/lib/calendar-query-cache";
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Copy, Check } from 'lucide-react';
import { Input } from "@/components/ui/input";
import { AnnualWorkPlanWorkspace } from '@/components/AnnualWorkPlanWorkspace';
import { deleteUnlockedChildSession } from '@/utils/delete-child-session';
import { PrivateSharedPlansPanel } from "@/components/PrivateSharedPlansPanel";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ChildProfileTabSwitcher } from "@/components/child-profile/ChildProfileTabSwitcher";
import { HomePracticeWeeklySummary } from "@/components/HomePracticeWeeklySummary";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ClinicalWorkDisclaimer } from "@/components/ClinicalWorkDisclaimer";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ChildProfileHeader } from "@/components/child-profile/ChildProfileHeader";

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
  const [editChildOpen, setEditChildOpen] = useState(false);
  const [calendarEventOpen, setCalendarEventOpen] = useState(false);
  const [initialObservationOpen, setInitialObservationOpen] = useState(false);
  const [parentConversationOpen, setParentConversationOpen] = useState(false);
  const [reportShareOpen, setReportShareOpen] = useState(false);
  const [assistantOverviewTab, setAssistantOverviewTab] = useState("insights");
  const [documentFilter, setDocumentFilter] = useState("all");
  const [quickFabVisible, setQuickFabVisible] = useState(true);
  const [documentActionsVisible, setDocumentActionsVisible] = useState(false);
  const [documentActionsHighlighted, setDocumentActionsHighlighted] = useState(false);
  const documentActionsHighlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reportsEnabled = true;
  const { reports, loading: reportsLoading, unreadInsights = [] } = useAIReports(id, reportsEnabled);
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
    activeTab === 'sessions'
      || activeTab === 'programs'
      || activeTab === 'documents'
      || assistantOpen
      || quickSessionOpen,
  );
  const adaptiveGoalEvidenceQuery = useQuery({
    queryKey: ["adaptive-session-goal-evidence", id],
    queryFn: async (): Promise<AdaptiveGoalSessionEvidence[]> => {
      if (!id) return [];
      const { data: cycles, error: cyclesError } = await supabase
        .from("adaptive_session_cycles")
        .select("id")
        .eq("scope", "private")
        .eq("child_id", id)
        .is("organization_id", null);
      if (cyclesError) throw cyclesError;
      const cycleIds = (cycles || []).map((cycle) => cycle.id);
      if (cycleIds.length === 0) return [];
      const { data: steps, error: stepsError } = await supabase
        .from("adaptive_session_steps")
        .select("id,linked_private_session_id,goal_id,goal_title,outcome,actual_support_level,therapist_note,completed_at")
        .in("cycle_id", cycleIds)
        .eq("status", "completed")
        .not("linked_private_session_id", "is", null);
      if (stepsError) throw stepsError;
      return (steps || []).flatMap((step) => {
        if (
          !step.linked_private_session_id
          || (step.outcome !== "achieved" && step.outcome !== "in_progress" && step.outcome !== "needs_more_practice")
        ) return [];
        const support = step.actual_support_level === "full"
          || step.actual_support_level === "partial"
          || step.actual_support_level === "independent"
          ? step.actual_support_level
          : undefined;
        return [{
          id: step.id,
          linkedPrivateSessionId: step.linked_private_session_id,
          goalId: step.goal_id,
          goalTitle: step.goal_title,
          outcome: step.outcome,
          actualSupportLevel: support,
          completedAt: step.completed_at || undefined,
          therapistNote: step.therapist_note || undefined,
        }];
      });
    },
    enabled: Boolean(
      id
      && user
      && (
        activeTab === "sessions"
        || activeTab === "programs"
        || activeTab === "documents"
        || assistantOpen
        || quickSessionOpen
      ),
    ),
  });
  const sessionDateById = new Map(sessions.map((session) => [session.id, session.date]));
  const adaptiveGoalEvidence = (adaptiveGoalEvidenceQuery.data || []).map((step) => ({
    ...step,
    sessionDate: step.linkedPrivateSessionId
      ? sessionDateById.get(step.linkedPrivateSessionId) || step.completedAt
      : step.completedAt,
  }));
  const sessionCountLoading = sessionsLoading || adaptiveGoalEvidenceQuery.isLoading;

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
    () => getPrivateLastSessionGoalContext(agreedGoals, sessions, adaptiveGoalEvidence),
    [agreedGoals, sessions, adaptiveGoalEvidence],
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
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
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
    if (activeTab !== "documents") {
      setDocumentActionsVisible(false);
      return;
    }
    const actions = document.getElementById("professional-document-actions");
    if (!actions || typeof IntersectionObserver === "undefined") {
      setDocumentActionsVisible(false);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      setDocumentActionsVisible(Boolean(entry?.isIntersecting));
    }, { threshold: 0.12 });
    observer.observe(actions);
    return () => observer.disconnect();
  }, [activeTab]);

  useEffect(() => () => {
    if (documentActionsHighlightTimeoutRef.current) {
      clearTimeout(documentActionsHighlightTimeoutRef.current);
    }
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
    invalidateCalendarQueries(queryClient, { includeChildren: true });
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
    if (sessionCountLoading || documentedSessionCount < 1) {
      showError("יש לתעד לפחות מפגש אחד לפני הפקת המסמך");
      return;
    }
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
      !child.isProfileComplete(therapist?.profession)
        ? 'profile'
        : priorGoals.length > 0
          ? 'generate'
          : 'goals',
    );
  }, [child, quickAction, reports, reportsLoading, therapist?.profession]);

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

  const isProfileComplete = child.isProfileComplete(therapist?.profession);
  const yearlyGoals = Array.isArray(child.yearlyGoals) ? child.yearlyGoals : [];
  const storedGoalStatuses = Object.fromEntries(
    normalizeApprovedGoals(yearlyGoals).map((goal) => [goal.id, goal.status]),
  );
  const agreedGoalStatuses = {
    ...latestGoalStatuses(agreedGoals, sessions, "private", adaptiveGoalEvidence),
    // The approved status saved on the child record remains authoritative;
    // session and adaptive events add history without silently replacing it.
    ...storedGoalStatuses,
  };
  const lastPracticedAt = latestGoalPracticeDates(agreedGoals, sessions, "private", adaptiveGoalEvidence);
  const documentedSessionCount = countDocumentedSessions(sessions, adaptiveGoalEvidence);
  const isFirstValueChildProfile =
    !childLoading &&
    !sessionsLoading &&
    !reportsLoading &&
    sessions.length === 0 &&
    agreedGoals.length === 0;
  const openQuickSession = (goal?: AgreedGoal) => {
    setQuickSessionGoal(goal || null);
    setActiveTab("sessions");
    setQuickSessionOpen(true);
  };
  const focusDocumentActions = () => {
    document.getElementById("professional-document-actions")
      ?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    setDocumentActionsHighlighted(true);
    if (documentActionsHighlightTimeoutRef.current) {
      clearTimeout(documentActionsHighlightTimeoutRef.current);
    }
    documentActionsHighlightTimeoutRef.current = setTimeout(
      () => setDocumentActionsHighlighted(false),
      1500,
    );
    if (sessionCountLoading) {
      showError("מפגשי התיק עדיין נטענים. אפשר לנסות שוב אחרי שהטעינה תסתיים.");
    } else if (documentedSessionCount < 1) {
      showError("כדי להפיק סיכום טיפול או עדכון להורים יש לתעד תחילה מפגש אחד לפחות.", {
        action: {
          label: "תיעוד מפגש",
          onClick: () => {
            setQuickSessionGoal(null);
            setSessionPrefill(null);
            setActiveTab("sessions");
            setQuickSessionOpen(true);
          },
        },
      });
    }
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
        <ChildProfileHeader
          name={child.name}
          subtitle={`${child.getAgeDisplay()} · ${therapist?.profession || "מטפל/ת"}${child.isLocked ? " · תיק נעול" : ""}`}
          backLabel="חזרה לרשימת המטופלים"
          onBack={() => navigate("/dashboard")}
          testId="private-child-profile-header"
          actions={
            <>
              <Button
                type="button"
                variant="outline"
                className="relative h-9 shrink-0 gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[#315c50]"
                aria-label={unreadInsights.length > 0 ? `תובנות, ${unreadInsights.length} שלא נקראו` : "תובנות"}
                title="מבט על ותובנות"
                onClick={() => setAssistantOpen(true)}
                data-testid="button-open-professional-assistant"
              >
                <Lightbulb className="h-4 w-4" aria-hidden="true" />
                <span>תובנות</span>
                {unreadInsights.length > 0 && <span className="grid min-h-4 min-w-4 place-items-center rounded-full bg-[#315c50] px-1 text-[9px] font-bold text-white" data-testid="badge-unread-insights">{unreadInsights.length}</span>}
              </Button>
              <DropdownMenu dir="rtl">
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" className="h-9 shrink-0 gap-1 rounded-lg px-2.5 text-xs font-semibold" aria-label="פעולות" data-testid="button-private-profile-menu">
                    פעולות
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-56">
                  <DropdownMenuItem onSelect={() => setEditChildOpen(true)} data-testid="menu-edit-child">עריכת פרטי ילד</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setSettingsOpen(true)} data-testid="menu-private-shared-plans">מסגרת ותוכניות משותפות</DropdownMenuItem>
                  {user?.id === child.therapistId ? (
                    <DropdownMenuItem onSelect={() => setCalendarEventOpen(true)} data-testid="menu-add-child-calendar-event">הוספה ליומן</DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem disabled title="רק בעל/ת התיק יכול/ה לשייך את הילד/ה ליומן הפרטי">אין הרשאת יומן</DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={() => setInitialObservationOpen(true)} data-testid="menu-initial-observation">תצפית ראשונית</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setParentConversationOpen(true)} data-testid="menu-parent-conversation">שיחת הורים</DropdownMenuItem>
                  {user?.id === child.therapistId && (
                    <DropdownMenuItem
                      onSelect={() => setReportShareOpen(true)}
                      disabled={!existingIep?.id}
                      data-testid="menu-share-iep"
                    >
                      שיתוף תל״א
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    disabled={exportingDossier}
                    onSelect={() => {
                      if (exportingDossier) return;
                      setExportingDossier(true);
                      void downloadChildDossier(child.id, child.name)
                        .then((preview) => { if (preview) setDocxPreviewDocument(preview); })
                        .finally(() => setExportingDossier(false));
                    }}
                    data-testid="button-export-child-dossier"
                  >
                    {exportingDossier ? "מייצא תיק…" : "ייצוא תיק ילד מלא"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
        />
        <EditChildDialog
          child={child}
          onSuccess={invalidateChild}
          therapistProfession={therapist?.profession}
          open={editChildOpen}
          onOpenChange={setEditChildOpen}
          hideTrigger
        />
        {user?.id === child.therapistId && (
          <AddEventDialog
            children={[child]}
            initialChildId={child.id}
            initialChildType="private"
            onSuccess={() => void queryClient.invalidateQueries({ queryKey: ["calendar_events"] })}
            open={calendarEventOpen}
            onOpenChange={setCalendarEventOpen}
            hideTrigger
          />
        )}
        <InitialObservationDialog
          child={child}
          agreedGoals={reportsLoading ? undefined : agreedGoals}
          onSuccess={invalidateChild}
          open={initialObservationOpen}
          onOpenChange={setInitialObservationOpen}
        />
        <ParentConversationDialog
          child={child}
          onSuccess={invalidateChild}
          open={parentConversationOpen}
          onOpenChange={setParentConversationOpen}
        />
        {user?.id === child.therapistId && existingIep?.id && (
          <CollaboratorsDialog
            childId={id}
            childName={child.name}
            reportId={existingIep.id}
            reportTitle={existingIep.title}
            open={reportShareOpen}
            onOpenChange={setReportShareOpen}
            hideTrigger
          />
        )}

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
            {isFirstValueChildProfile && child.therapistId === user?.id && (
              <section
                dir="rtl"
                className="rounded-2xl border border-[#cfe1dc] bg-gradient-to-br from-white to-[#edf6f2] p-4 shadow-sm sm:p-5"
                data-testid="first-value-child-launchpad"
              >
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-[#14324a]">איך תרצו להתחיל עם התיק?</h2>
                  <p className="text-xs leading-5 text-slate-600">
                    אפשר לתעד בחופשיות או להתחיל מהגדרת מטרות ותוכנית.
                  </p>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <Button
                    type="button"
                    className="min-h-12 justify-start gap-2 rounded-xl bg-[#176b68] text-right text-sm font-bold text-white hover:bg-[#125b59]"
                    onClick={() => setQuickSessionOpen(true)}
                    data-testid="button-record-first-session"
                  >
                    <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      <span className="block">תיעוד מפגש ראשון</span>
                      <span className="block text-[11px] font-normal text-white/85">כתבו חופשי בנקודות וה-AI יסדר לתיעוד</span>
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-12 justify-start gap-2 rounded-xl border-[#176b68]/30 bg-white text-right text-sm font-bold text-[#176b68]"
                    onClick={() => launchWizard(isProfileComplete ? "goals" : "profile")}
                    data-testid="button-build-first-iep-goals"
                  >
                    <Target className="h-4 w-4 shrink-0" aria-hidden="true" />
                    בניית תל״א ומטרות ראשונות
                  </Button>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 border-t border-[#dce9e4] pt-3">
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-10 justify-start px-2 text-xs font-semibold text-slate-700"
                    onClick={() => setInitialObservationOpen(true)}
                    data-testid="button-first-value-initial-observation"
                  >
                    תצפית ראשונית
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-10 justify-start px-2 text-xs font-semibold text-slate-700"
                    onClick={() => setParentConversationOpen(true)}
                    data-testid="button-first-value-parent-conversation"
                  >
                    שיחת הורים
                  </Button>
                </div>
              </section>
            )}
            {child.therapistId === user?.id && <AdaptiveSessionLogWorkspace
              scope="private"
              compact
              childId={child.id}
              childName={child.name}
              profession={therapist?.profession || ""}
              approvedGoals={agreedGoals.map((goal) => ({ id: goal.id, description: goal.description, category: goal.category }))}
              approvedGoalsLoading={reportsLoading}
              onNoApprovedGoals={() => launchWizard(isProfileComplete ? "goals" : "profile")}
              worksheetAge={typeof child.age === "number" ? child.age : undefined}
              worksheetProfileComplete={isWorksheetProfileComplete(child, therapist?.profession)}
            />}
            <div className="space-y-4 md:space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 md:gap-4">
                <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                  <ClipboardList className="text-primary" />
                  היסטוריית מפגשים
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
              {sessionCountLoading ? (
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
                      <CardContent className="p-3.5 md:p-4">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <p className="text-sm font-bold text-slate-900" data-testid={`private-session-date-${s.id}`}>{formatAppDate(s.date)}</p>
                            {s.is_locked && (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600" data-testid={`private-session-locked-${s.id}`}>
                                <Lock className="h-3 w-3" aria-hidden="true" /> נעול
                              </span>
                            )}
                          </div>
                          <DropdownMenu dir="rtl">
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-10 w-10 shrink-0 rounded-lg text-slate-600"
                                aria-label={`פעולות למפגש ${formatAppDate(s.date)}`}
                                data-testid={`button-private-session-menu-${s.id}`}
                              >
                                <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="min-w-48">
                              <DropdownMenuItem onSelect={() => handleCopySession(s)} data-testid={`menu-copy-private-session-${s.id}`}>
                                {copiedSessionId === s.id ? <Check className="ml-2 h-4 w-4" aria-hidden="true" /> : <Copy className="ml-2 h-4 w-4" aria-hidden="true" />}
                                {copiedSessionId === s.id ? "התיעוד הועתק" : "העתקת תיעוד"}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={s.is_locked}
                                onSelect={() => setEditingSessionId(s.id)}
                                data-testid={`menu-edit-private-session-${s.id}`}
                              >
                                <Pencil className="ml-2 h-4 w-4" aria-hidden="true" />
                                עריכת מפגש
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() => {
                                  setSelectedSessionId(s.id);
                                  if (s.is_locked) void handleToggleSessionLock(s.id);
                                  else setLockSessionDialogOpen(true);
                                }}
                                data-testid={`menu-toggle-private-session-lock-${s.id}`}
                              >
                                {s.is_locked ? <Unlock className="ml-2 h-4 w-4" aria-hidden="true" /> : <Lock className="ml-2 h-4 w-4" aria-hidden="true" />}
                                {s.is_locked ? "ביטול נעילה" : "נעילת מפגש"}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={s.is_locked}
                                className="text-red-700 focus:text-red-700"
                                onSelect={() => { setSelectedSessionId(s.id); setDeleteSessionDialogOpen(true); }}
                                data-testid={`menu-delete-private-session-${s.id}`}
                              >
                                <Trash2 className="ml-2 h-4 w-4" aria-hidden="true" />
                                מחיקת מפגש
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                          {!s.is_locked && (
                            <SessionDialog
                              session={s}
                              childId={child.id}
                              childName={child.name}
                              profession={therapist?.profession}
                              agreedGoals={agreedGoals}
                              onSuccess={invalidateSessions}
                              open={editingSessionId === s.id || searchParams.get("sessionId") === s.id}
                              onOpenChange={(open) => {
                                if (open) setEditingSessionId(s.id);
                                else {
                                  setEditingSessionId(null);
                                  if (searchParams.get("sessionId") === s.id) closeLinkedSession(false);
                                }
                              }}
                            />
                          )}
                        </div>
                        <p className="line-clamp-3 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90" data-testid={`private-session-summary-${s.id}`}>{formatSessionSummaryForDisplay(s.observations)}</p>
                        {parseWorkedGoalIds(s.observations).length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5" data-testid={`private-session-goals-${s.id}`}>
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
          </div>
          </TabsContent>

          <TabsContent value="programs" className="mt-0 outline-none">
            <div className="space-y-4 outline-none" data-testid="private-programs-tab">
              <section className="rounded-xl border border-slate-200 bg-white px-3 shadow-sm" data-testid="child-goals-section">
                <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="flex min-h-11 items-center gap-2">
                    <h2 className="text-sm font-semibold text-slate-800">מטרות מאושרות וסטטוס</h2>
                    <span className="text-xs text-slate-500">{reportsLoading ? "טוען…" : `${agreedGoals.length} מטרות`}</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={() => launchWizard("goals")}
                    data-testid="button-edit-approved-goals-from-section"
                  >
                    עריכת מטרות
                  </Button>
                </div>
                <details className="border-t border-slate-100" data-testid="child-goals-disclosure">
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-800">
                    הצגת המטרות וההתקדמות
                  </summary>
                  <div className="space-y-3 pb-3">
                    <AgreedGoalsSummary
                      goals={agreedGoals}
                      loading={reportsLoading}
                      privateMode
                      goalStatuses={agreedGoalStatuses}
                      lastPracticedAt={lastPracticedAt}
                      onQuickRecordGoal={openQuickSession}
                    />
                    {agreedGoals.length > 0 && (
                      <section data-testid="goal-session-progress-section">
                        <h3 className="mb-2 text-sm font-semibold text-slate-700">התקדמות מתוך מפגשים</h3>
                        <GoalSessionProgress
                          goals={agreedGoals}
                          sessions={sessions}
                          mode="private"
                          adaptiveSteps={adaptiveGoalEvidence}
                          adaptiveLoading={adaptiveGoalEvidenceQuery.isLoading}
                          adaptiveUnavailable={Boolean(adaptiveGoalEvidenceQuery.error)}
                        />
                      </section>
                    )}
                    {yearlyGoals.length > 0 && (
                      <section className="space-y-2" data-testid="annual-goal-status-section">
                        <h3 className="text-sm font-semibold text-slate-700">סטטוס מטרות שנתיות</h3>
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
                      </section>
                    )}
                  </div>
                </details>
              </section>
              <button type="button" onClick={() => setSettingsOpen(true)} className="min-h-10 text-xs font-semibold text-[#315c50] underline underline-offset-2" data-testid="button-open-shared-plans-from-programs">
                תוכניות משותפות למסגרת ולשנה
              </button>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-white p-1" role="tablist" aria-label="בחירת תוכנית">
                {[
                  { id: "active", label: "תל״א אישית" },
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
                  /> : <p className="rounded-xl border border-dashed bg-white p-5 text-sm text-slate-600">עדיין לא נוצרה תל״א פעילה. אפשר להתחיל מתוך פעולות מקצועיות במסמכים.</p>}
                </section>
              )}
              {programTab === "annual" && (child.therapistId === user?.id ? <AnnualWorkPlanWorkspace
                compactHeader
                scope="private"
                childId={child.id}
                childName={child.name}
                profession={therapist?.profession}
                approvedGoals={agreedGoals.map((goal) => ({
                  id: goal.id,
                  description: goal.description,
                  category: goal.category,
                  profession: goal.profession,
                  status: goal.status,
                }))}
                approvedGoalsReady={!reportsLoading}
                ageBand={child.getAgeDisplay()}
                privateChildProfile={{
                  age: child.age,
                  birthDate: child.birthDate,
                  selectedDomainIds: child.selectedDomainIds,
                  sensory_status: child.sensoryStatus,
                  motor_gross_status: child.motorGrossStatus,
                  motor_fine_status: child.motorFineStatus,
                  social_status: child.socialStatus,
                  cognitive_status: child.cognitiveStatus,
                  adl_status: child.adlStatus,
                  sensory_notes: child.sensoryNotes,
                  motor_gross_notes: child.motorGrossNotes,
                  motor_fine_notes: child.motorFineNotes,
                  social_notes: child.socialNotes,
                  cognitive_notes: child.cognitiveNotes,
                  adl_notes: child.adlNotes,
                }}
                onCompleteProfile={() => launchWizard("profile")}
                onEditChildProfile={() => setEditChildOpen(true)}
                onEditApprovedGoals={() => launchWizard("goals")}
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
                יצירת מסמך
              </h2>
              <p className="text-xs leading-5 text-slate-500">כאן יוצרים מסמכים לשיתוף ולהורדה. תצפיות ושיחות הורים נמצאות בתפריט ⋯.</p>
              {sessionsLoading ? (
                <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600" role="status" data-testid="report-session-count-loading">
                  המפגשים המתועדים עדיין נטענים…
                </p>
              ) : documentedSessionCount === 0 ? (
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900" role="status" data-testid="report-session-count-empty">
                  כדי ליצור סיכום טיפול או עדכון להורים, יש לתעד קודם לפחות מפגש אחד.
                </p>
              ) : documentedSessionCount < 3 ? (
                <p className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-900" role="status" data-testid="report-session-count-limited">
                  המסמך יתבסס על {documentedSessionCount} {documentedSessionCount === 1 ? "מפגש מתועד" : "מפגשים מתועדים"} בלבד; לא יוסקו מסקנות על מגמה לאורך זמן.
                </p>
              ) : null}
              <div
                id="professional-document-actions"
                className={`grid grid-cols-2 gap-2 rounded-2xl transition-shadow duration-200 sm:gap-3 ${documentActionsHighlighted ? "ring-4 ring-emerald-300 shadow-lg" : ""}`}
                data-testid="professional-document-actions"
                data-highlighted={documentActionsHighlighted ? "true" : "false"}
              >
                <Button
                  variant="outline"
                  className="h-auto py-4 px-4 rounded-2xl justify-start gap-3 border-pink-200 text-pink-700 bg-pink-50/40"
                  disabled={creatingKind !== null || sessionCountLoading || documentedSessionCount < 1}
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
                  disabled={creatingKind !== null || sessionCountLoading || documentedSessionCount < 1}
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
            <PrivateSharedPlansPanel childId={child.id} childName={child.name} therapistProfession={therapist?.profession} />
          </SheetContent>
        </Sheet>
        <Sheet open={assistantOpen} onOpenChange={setAssistantOpen}>
          <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto rounded-t-2xl bg-[#f7faf8] p-4 sm:p-6" data-testid="professional-assistant-sheet">
            <SheetHeader className="mb-4 text-right"><SheetTitle>מבט על ותובנות</SheetTitle><SheetDescription>תובנות, התראות, מגמות ותרגול ביתי. יש לבחון הצעות לפי שיקול הדעת המקצועי.</SheetDescription></SheetHeader>
            <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1" role="tablist" aria-label="תוכן מבט העל">
              <button type="button" role="tab" aria-selected={assistantOverviewTab === "insights"} onClick={() => setAssistantOverviewTab("insights")} className={`min-h-10 rounded-lg px-2 text-xs font-semibold ${assistantOverviewTab === "insights" ? "bg-[#e8f1ed] text-[#315c50]" : "text-slate-600"}`} data-testid="overview-tab-insights">תובנות והתראות</button>
              <button type="button" role="tab" aria-selected={assistantOverviewTab === "trends"} onClick={() => setAssistantOverviewTab("trends")} className={`min-h-10 rounded-lg px-2 text-xs font-semibold ${assistantOverviewTab === "trends" ? "bg-[#e8f1ed] text-[#315c50]" : "text-slate-600"}`} data-testid="overview-tab-trends">מגמות ותרגול ביתי</button>
            </div>
            {assistantOverviewTab === "insights" ? (
              <div role="tabpanel" data-testid="overview-panel-insights">
                <AIAgentPanel
                  childId={child.id}
                  childName={child.name}
                  profession={therapist?.profession}
                  gender={child.gender}
                  reportShareAuthorId={user?.id}
                  child={{ name: child.name, age: child.age, diagnosis: child.diagnosis }}
                  hideClinicalDisclaimer
                  compactPrivateActions
                  documentedSessionCount={documentedSessionCount}
                  sessionCountLoading={sessionCountLoading}
                />
              </div>
            ) : (
              <div role="tabpanel" className="space-y-5" data-testid="overview-panel-trends">
                {!sessionsLoading && sessions.length >= 2 && (
                  <section className="space-y-3" data-testid="session-progress-section">
                    <h2 className="flex items-center gap-2 text-lg font-bold"><TrendingUp className="text-primary" />מגמות התקדמות</h2>
                    <Card className="border-none bg-white shadow-sm">
                      <CardContent className="p-4 md:p-6">
                        <React.Suspense fallback={<Skeleton className="h-[280px] w-full animate-pulse rounded-2xl md:h-[350px]" />}>
                          <SessionProgressChart
                            sessions={sessions}
                            onEditSession={(sessionId) => {
                              setSearchTerm("");
                              setAssistantOpen(false);
                              setActiveTab("sessions");
                              setEditingSessionId(sessionId);
                            }}
                          />
                        </React.Suspense>
                      </CardContent>
                    </Card>
                  </section>
                )}
                <ClinicalInsights sessions={sessions} />
                {user?.id === child.therapistId && <HomePracticeWeeklySummary childId={child.id} />}
              </div>
            )}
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
          initialGoalStatus={quickSessionGoal ? toEditableGoalStatus(agreedGoalStatuses[quickSessionGoal.id]) : undefined}
          lastSessionContext={lastSessionContext}
        />
        {quickFabVisible && !documentActionsVisible && !quickSessionOpen && !wizardOpen && !settingsOpen && !assistantOpen && !lockSessionDialogOpen && !deleteSessionDialogOpen && !docxPreviewDocument && activeTab === "documents" && (
          <Button
            type="button"
            className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] left-4 z-40 min-h-11 rounded-full bg-[#315c50] px-4 text-sm font-bold text-white shadow-lg md:hidden"
            onClick={focusDocumentActions}
            aria-label="מעבר להפקת מסמך"
            data-testid="button-context-mobile-fab"
          >
            <Plus className="ml-1 h-4 w-4" />
            הפקת מסמך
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