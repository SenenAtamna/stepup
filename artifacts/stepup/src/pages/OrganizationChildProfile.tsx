import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OrganizationCapabilityBoundary } from "@workspace/stepup-catalog/capability-boundary";
import { capabilityAvailable, type CapabilityPolicy } from "@workspace/stepup-catalog/organization-capabilities";
import { ArrowRight, CalendarDays, Check, ChevronDown, ClipboardList, Eye, FileDown, Loader2, MessageSquareText, Plus, Target, Users } from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";
import { OrganizationIepPanel, type OrganizationIep, type OrganizationIepContent } from "@/components/OrganizationIepPanel";
import { OrganizationClinicalProfileEditor } from "@/components/OrganizationClinicalProfileEditor";
import type { OrganizationClinicalProfile } from "@/utils/organization-clinical-profile";
import { OrganizationObservationDialog, type OrganizationObservation } from "@/components/OrganizationObservationDialog";
import { OrganizationSessionForm } from "@/components/OrganizationSessionForm";
import { OrganizationParentConversationDialog } from "@/components/OrganizationParentConversationDialog";
import { OrganizationReportsPanel } from "@/components/OrganizationReportsPanel";
import { OrganizationEcologicalPanel } from "@/components/OrganizationEcologicalPanel";
import { AnnualWorkPlanWorkspace } from "@/components/AnnualWorkPlanWorkspace";
import { OrganizationEditChildDetailsDialog } from "@/components/OrganizationEditChildDetailsDialog";
import { getProfessionSessionForm } from "@/utils/profession-session-form-schema";
import { getProfessionLabel } from "@/utils/profession-form-config";
import { AgreedGoalsSummary } from "@/components/AgreedGoalsSummary";
import { normalizeAgreedGoals, type AgreedGoal } from "@/lib/agreed-goals";
import { GoalSessionProgress } from "@/components/GoalSessionProgress";
import {
  countDocumentedSessions,
  getLastSessionGoalContext,
  latestGoalPracticeDates,
  latestGoalStatuses,
  toEditableGoalStatus,
} from "@/lib/session-loop";
import { resolveWorksheetProfession } from "@workspace/stepup-catalog/worksheet-professions";
import AdaptiveSessionLogWorkspace from "@/components/AdaptiveSessionLogWorkspace";
import { ChildProfileTabSwitcher } from "@/components/child-profile/ChildProfileTabSwitcher";
import { ChildProfileHeader } from "@/components/child-profile/ChildProfileHeader";

type Assignment = {
  id: string;
  therapistId: string;
  role: string;
  status: string;
  isPrimary?: boolean;
  therapistName?: string;
  organizationRole?: string;
  profession?: string;
};
type OrganizationChild = {
  id: string;
  name: string;
  age?: number;
  educationalSettingType?: string | null;
  classId?: string | null;
  className?: string;
  status?: string;
  assignments?: Assignment[];
};
type OrganizationSession = {
  id: string;
  childId: string;
  therapistId: string;
  date: string;
  type: string;
  note: string;
  formData?: Record<string, unknown>;
};
type OrganizationNote = {
  id: string;
  childId: string;
  authorId: string;
  authorName?: string;
  body: string;
  createdAt: string;
};
type OrganizationGoal = {
  id: string;
  childId: string;
  title: string;
  category?: string;
  progress?: number;
};
type OrganizationWorkspace = {
  capabilities?: CapabilityPolicy;
  currentUserId?: string;
  currentUserName?: string;
  currentUserProfession?: string;
  currentUserRole?: "admin" | "manager" | "therapist" | "member";
  childActions?: {
    canRecordSession?: boolean;
    canAddNote?: boolean;
    canAddObservation?: boolean;
    canManageIep?: boolean;
    canEditOwnProfile?: boolean;
  };
  organization?: { id: string; name: string; type?: string | null };
  children?: OrganizationChild[];
  sessions?: OrganizationSession[];
  goals?: OrganizationGoal[];
  notes?: OrganizationNote[];
  observations?: OrganizationObservation[];
  ieps?: OrganizationIep[];
  clinicalProfiles?: OrganizationClinicalProfile[];
  agreedGoals?: AgreedGoal[];
  agreedGoalsUnavailable?: boolean;
  clinicalProfileSetupRequired?: boolean;
};

const ORGANIZATION_SCHEMA_SETUP_REQUIRED_CODE = "organization_schema_setup_required";

function normalizeIep(iep: any): OrganizationIep {
  const content = (iep.content || {}) as Partial<OrganizationIepContent>;
  const rawPeriod = iep.period || "";
  return {
    ...iep,
    childId: iep.childId || iep.child_id,
    schoolYear: iep.schoolYear || iep.school_year || "",
    period: rawPeriod === "beginning" ? "תחילת שנה"
      : rawPeriod === "mid" ? "אמצע שנה"
        : rawPeriod === "end" ? "סוף שנה"
          : rawPeriod,
    isActive:
      iep.isActive === true ||
      iep.isActive === 1 ||
      iep.isActive === "true" ||
      iep.is_active === true ||
      iep.is_active === 1 ||
      iep.is_active === "true",
    createdAt: iep.createdAt || iep.created_at || "",
    content: {
      summary: content.summary || "",
      strengths_and_successes: content.strengths_and_successes || "",
      present_level: content.present_level || "",
      goals: Array.isArray(content.goals) ? content.goals : [],
      recommendations: content.recommendations || "",
      parent_recommendations: content.parent_recommendations || "",
      history: content.history || "",
    },
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function displaySessionValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(displaySessionValue).filter(Boolean).join(" · ");
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function sessionQuestionnaire(formData?: Record<string, unknown>) {
  if (!formData || Object.keys(formData).length === 0) return null;
  const answers = asRecord(formData.answers);
  const labels = asRecord(formData.fieldLabels);
  const reserved = new Set(["profession", "formTitle", "fieldLabels", "answers", "worked_goals", "goal_progress"]);
  const source = Object.keys(answers).length
    ? answers
    : Object.fromEntries(Object.entries(formData).filter(([key]) => !reserved.has(key)));
  const answerRows = Object.entries(source)
    .map(([id, value]) => ({
      id,
      label: typeof labels[id] === "string" ? labels[id] as string : id,
      value: displaySessionValue(value),
    }))
    .filter((item) => item.value);
  const goals = Array.isArray(formData.worked_goals)
    ? formData.worked_goals.map((goal: any) => ({
        id: typeof goal === "string" ? goal : String(goal?.id || goal?.description || ""),
        description: typeof goal === "string" ? goal : String(goal?.description || ""),
      })).filter((goal) => goal.description)
    : [];
  if (!answerRows.length && !goals.length) return null;
  return {
    title: typeof formData.formTitle === "string" ? formData.formTitle : "שאלון מקצועי",
    answerRows,
    goals,
  };
}

export default function OrganizationChildProfile() {
  const { organizationId, childId } = useParams();
  return <OrganizationCapabilityBoundary organizationId={organizationId || ""}>
    <OrganizationChildRecord key={`${organizationId}:${childId}`} />
  </OrganizationCapabilityBoundary>;
}

function OrganizationChildRecord() {
  const { organizationId, childId } = useParams();
  const id = childId;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [workspace, setWorkspace] = useState<OrganizationWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authorizationDenied, setAuthorizationDenied] = useState(false);
  const [schemaSetupRequired, setSchemaSetupRequired] = useState(false);
  const [savingTeamNote, setSavingTeamNote] = useState(false);
  const [teamNote, setTeamNote] = useState("");
  const [teamNoteError, setTeamNoteError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("sessions");
  const [editChildDetailsOpen, setEditChildDetailsOpen] = useState(false);
  const [parentConversationOpen, setParentConversationOpen] = useState(false);
  const [programTab, setProgramTab] = useState("organization_iep");
  const [agreedGoalsFilter, setAgreedGoalsFilter] = useState<"mine" | "all">("mine");
  const [moreSection, setMoreSection] = useState("");
  const [pendingSectionNavigation, setPendingSectionNavigation] = useState<{
    tab: string;
    targetId: string;
    moreSection?: string;
  } | null>(null);
  const [sessionFormOpen, setSessionFormOpen] = useState(false);
  const [sessionPrefill, setSessionPrefill] = useState<{
    date?: string;
    time?: string;
    calendarEventId?: string;
  } | null>(null);
  const [quickSessionGoal, setQuickSessionGoal] = useState<AgreedGoal | null>(null);
  const sessionLaunchHandledRef = useRef(false);
  const handledSessionNavigation = useRef<string | null>(null);
  const initializedTabContext = useRef<string | null>(null);
  const requestGeneration = useRef(0);
  const workspaceLoaded = useRef(false);

  useEffect(() => {
    const pending = pendingSectionNavigation;
    if (
      !pending ||
      pending.tab !== activeTab ||
      (pending.moreSection && pending.moreSection !== moreSection)
    ) return;

    let attempts = 0;
    let timeout = 0;
    const scrollWhenVisible = () => {
      const target = document.getElementById(pending.targetId);
      if (target && !target.closest("[hidden]")) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        setPendingSectionNavigation(null);
        return;
      }
      attempts += 1;
      if (attempts >= 20) {
        setPendingSectionNavigation(null);
        return;
      }
      timeout = window.setTimeout(scrollWhenVisible, 50);
    };

    timeout = window.setTimeout(scrollWhenVisible, 0);
    return () => window.clearTimeout(timeout);
  }, [activeTab, moreSection, pendingSectionNavigation]);

  const navigateToSection = (
    tab: string,
    targetId: string,
    openMoreSection?: string,
  ) => {
    setPendingSectionNavigation({ tab, targetId, moreSection: openMoreSection });
    setActiveTab(tab);
    if (openMoreSection) setMoreSection(openMoreSection);
  };

  const loadWorkspace = useCallback(async (options: { background?: boolean } = {}) => {
    const generation = ++requestGeneration.current;
    if (!id || !organizationId) {
      setWorkspace(null);
      setLoading(false);
      setAuthorizationDenied(true);
      setError("יש לפתוח את התיק מתוך כתובת הארגון");
      return;
    }
    // Saving a different tab must not unmount the hidden ecological editors.
    const background = options.background === true || workspaceLoaded.current;
    if (!background) {
      setWorkspace(null);
      setLoading(true);
    }
    const result = await invokeApi("school-clinic/workspace", {}, {
      method: "GET",
      query: { organization_id: organizationId, child_id: id },
    });
    if (generation !== requestGeneration.current) return;
    if (result.error || result.data?.error) {
      const errorCode = result.error?.code || result.data?.code;
      const status = result.error?.status;
      const accessWasRevoked = status === 401 || status === 403;
      if (!background || accessWasRevoked) {
        setError(result.data?.error || result.error?.message || "לא ניתן לטעון את תיק הילד/ה");
        setAuthorizationDenied(accessWasRevoked);
        setSchemaSetupRequired(errorCode === ORGANIZATION_SCHEMA_SETUP_REQUIRED_CODE);
      }
      if (!background) setLoading(false);
      return;
    }
    const tabContextKey = `${organizationId || ""}:${id}`;
    if (initializedTabContext.current !== tabContextKey) {
      initializedTabContext.current = tabContextKey;
      setActiveTab("sessions");
      setProgramTab("organization_iep");
      setMoreSection("");
    }
    setWorkspace({
      ...result.data,
      observations: result.data?.observations || [],
      ieps: (result.data?.ieps || []).map(normalizeIep),
      sessions: (result.data?.sessions || []).map((session: any) => ({
        ...session,
        childId: session.childId || session.child_id,
        formData: session.formData || session.form_data,
      })),
    });
    workspaceLoaded.current = true;
    setError(null);
    setAuthorizationDenied(false);
    setSchemaSetupRequired(false);
    if (!background) setLoading(false);
  }, [id, organizationId]);

  useEffect(() => { void loadWorkspace(); return () => { ++requestGeneration.current; }; }, [loadWorkspace]);

  useEffect(() => {
    const refreshAfterAdaptiveRecord = (event: Event) => {
      const detail = (event as CustomEvent<{
        scope?: string;
        childId?: string;
        organizationId?: string;
      }>).detail;
      if (
        detail?.scope === "organization"
        && detail.childId === id
        && detail.organizationId === organizationId
      ) {
        void loadWorkspace({ background: true });
      }
    };
    window.addEventListener("stepup:adaptive-session-recorded", refreshAfterAdaptiveRecord);
    return () => window.removeEventListener("stepup:adaptive-session-recorded", refreshAfterAdaptiveRecord);
  }, [id, organizationId, loadWorkspace]);

  useEffect(() => {
    if (!id || workspace?.currentUserRole !== "manager") return;
    const refreshTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadWorkspace({ background: true });
      }
    }, 5_000);
    return () => window.clearInterval(refreshTimer);
  }, [id, loadWorkspace, workspace?.currentUserRole]);

  const child = useMemo(() => workspace?.children?.find((item) => item.id === id) || null, [workspace, id]);
  const sessions = useMemo(() => (workspace?.sessions || []).filter((session) => session.childId === id), [workspace, id]);
  const documentedSessionCount = countDocumentedSessions(sessions);
  const sessionCountLoading = loading;
  useEffect(() => {
    const requestedSessionId = searchParams.get("sessionId");
    if (!requestedSessionId) {
      handledSessionNavigation.current = null;
      return;
    }
    if (loading || !workspace || handledSessionNavigation.current === requestedSessionId) return;

    const linkedSession = sessions.find((session) => session.id === requestedSessionId);
    handledSessionNavigation.current = requestedSessionId;
    if (!linkedSession) {
      showError("התיעוד המקושר אינו זמין בתיק הזה או בהרשאות הנוכחיות.");
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("sessionId");
      setSearchParams(nextParams, { replace: true });
      return;
    }

    setActiveTab("sessions");
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(`organization-session-${linkedSession.id}`);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [loading, searchParams, sessions, setSearchParams, workspace]);
  const childGoals = useMemo(() => (workspace?.goals || []).filter((goal) => goal.childId === id), [workspace, id]);
  const teamNotes = useMemo(() => (workspace?.notes || []).filter((note) => note.childId === id), [workspace, id]);
  const careTeam = useMemo(() => (child?.assignments || []).filter((assignment) => assignment.status === "פעילה"), [child]);
  const clinicalProfiles = workspace?.clinicalProfiles || [];
  const savedAgreedGoals = normalizeAgreedGoals(workspace?.agreedGoals, {
    idPrefix: `organization-${id}`,
  });
  const clinicalIepProfiles = clinicalProfiles.filter((profile) =>
    profile.profession !== "גננת" && profile.profession !== "kindergarten_teacher");
  const currentProfession = workspace?.currentUserProfession
    || careTeam.find((assignment) => assignment.therapistId === workspace?.currentUserId)?.profession;
  const currentSessionProfession = getProfessionSessionForm(currentProfession)?.profession;
  const ecologicalAvailable = Boolean(organizationId) && capabilityAvailable(workspace?.capabilities, organizationId || "", "ecological_iep");
  const isKindergartenTeacher = currentProfession === "גננת";
  const isTeacherProfile = isKindergartenTeacher && ecologicalAvailable;
  const openEcologicalSection = () => {
    setProgramTab("ecological");
    navigateToSection("programs", "organization-ecological-iep");
  };
  const openEcologicalProfile = () => {
    setProgramTab("ecological");
    navigateToSection("programs", "organization-ecological-iep");
    window.dispatchEvent(new Event("stepup:eco-open-mine"));
  };
  const openProfessionalProfile = () => {
    navigateToSection("team", "organization-more-profile", "profile");
  };
  const openOrganizationIep = () => {
    setProgramTab("organization_iep");
    navigateToSection("programs", "organization-iep-tab");
  };
  const openOrganizationObservations = () => navigateToSection("team", "organization-more-observations", "observations");
  const openOrganizationTeam = () => navigateToSection("team", "organization-care-team", "team");
  const legacyActiveGoals = normalizeAgreedGoals(
    (workspace?.ieps || [])
      .filter((iep) => iep.isActive && iep.childId === id)
      .flatMap((iep) => iep.content.goals || [])
      .map((goal, index) => ({
        ...goal,
        id: goal.approvedGoalId || `legacy-iep-${index}`,
        profession: currentProfession,
        sourceLabel: "תל״א אישית פעילה",
      })),
    { idPrefix: `legacy-iep-${id}`, defaultProfession: currentProfession },
  );
  const agreedGoals = savedAgreedGoals.length ? savedAgreedGoals : legacyActiveGoals;
  const adaptiveClinicalProfile = clinicalProfiles.find((profile) =>
    profile.therapistId === workspace?.currentUserId
    && resolveWorksheetProfession(profile.profession) === resolveWorksheetProfession(currentProfession),
  );
  const currentUserClinicalProfile = clinicalProfiles.find((profile) =>
    profile.therapistId === workspace?.currentUserId,
  );
  const currentProfileProfessionMismatch = Boolean(
    currentUserClinicalProfile?.profession
    && currentProfession
    && resolveWorksheetProfession(currentUserClinicalProfile.profession) !== resolveWorksheetProfession(currentProfession),
  );
  const adaptiveApprovedGoals = agreedGoals
    .filter((goal) => !goal.profession || resolveWorksheetProfession(goal.profession) === resolveWorksheetProfession(currentProfession))
    .map((goal) => ({ id: goal.id, description: goal.description, category: goal.category }));
  const agreedGoalStatuses = latestGoalStatuses(agreedGoals, sessions, "organization");
  const lastPracticedAt = latestGoalPracticeDates(agreedGoals, sessions, "organization");
  const currentProfessionLabel = currentProfession ? getProfessionLabel(currentProfession) : "";
  const displayedAgreedGoalsCount = careTeam.length > 1 && currentProfessionLabel && agreedGoalsFilter === "mine"
    ? agreedGoals.filter((goal) => goal.profession && getProfessionLabel(goal.profession) === currentProfessionLabel).length
    : agreedGoals.length;
  const currentTherapistSessions = useMemo(
    () => sessions.filter((session) =>
      Boolean(workspace?.currentUserId) && session.therapistId === workspace?.currentUserId,
    ),
    [sessions, workspace?.currentUserId],
  );
  const lastSessionContext = useMemo(
    () => getLastSessionGoalContext(agreedGoals, currentTherapistSessions, "organization"),
    [agreedGoals, currentTherapistSessions],
  );
  const actions = workspace?.childActions || {};
  const canEditChildDetails = workspace?.currentUserRole === "manager";
  const canRecordSession = Boolean(actions.canRecordSession && currentSessionProfession);
  const canAddNote = Boolean(actions.canAddNote);
  const canAddObservation = Boolean(actions.canAddObservation);
  const canManageIep = Boolean(actions.canManageIep);
  const openOrganizationSession = (goal?: AgreedGoal) => {
    setQuickSessionGoal(goal || null);
    setActiveTab("sessions");
    setSessionFormOpen(true);
  };
  useEffect(() => {
    if (searchParams.get("sessionAction") !== "add") {
      sessionLaunchHandledRef.current = false;
      return;
    }
    if (sessionLaunchHandledRef.current || loading || !child) return;

    sessionLaunchHandledRef.current = true;
    const nextParams = new URLSearchParams(searchParams);
    ["sessionAction", "sessionDate", "sessionTime", "calendarEventId"].forEach((key) => nextParams.delete(key));
    setSearchParams(nextParams, { replace: true });

    if (!canRecordSession) {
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
    setQuickSessionGoal(null);
    setActiveTab("sessions");
    setSessionFormOpen(true);
  }, [canRecordSession, child, loading, searchParams, setSearchParams]);
  const canReviewAllNotes =
    workspace?.currentUserRole === "manager" || workspace?.currentUserRole === "admin";
  const isManagerReview = workspace?.currentUserRole === "manager" && !canRecordSession;

  const saveTeamNote = async (event: import("react").FormEvent) => {
    event.preventDefault();
    if (!id || !teamNote.trim() || savingTeamNote || !canAddNote) return;
    setSavingTeamNote(true);
    setTeamNoteError(null);
    const result = await invokeApi(`school-clinic/children/${id}/notes`, { body: teamNote.trim() }, { organizationId });
    if (result.error || result.data?.error) {
      const message = result.data?.error || result.error?.message || "לא ניתן לשמור את הערת הצוות";
      setTeamNoteError(message);
      showError(message);
      setSavingTeamNote(false);
      return;
    }
    setTeamNote("");
    setSavingTeamNote(false);
    await loadWorkspace();
    showSuccess("הערת הצוות נשמרה בתיק הילד/ה");
  };

  if (loading) {
    return <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-slate-500" dir="rtl" data-testid="organization-child-loading"><Loader2 className="h-5 w-5 animate-spin" />טוען את תיק הילד/ה...</div>;
  }
  if (error || !child) {
    return (
      <div className="space-y-4" dir="rtl">
        <Button type="button" variant="outline" onClick={() => navigate("/organization")} data-testid="button-back-to-organization"><ArrowRight className="ml-2 h-4 w-4" />חזרה לארגונים</Button>
        <Card
          className="border-none bg-white shadow-sm"
          data-testid={schemaSetupRequired ? "organization-child-setup-required" : authorizationDenied ? "organization-child-authorization-error" : "organization-child-error"}
        >
          <CardContent className="space-y-3 p-6 text-sm text-slate-600">
            {schemaSetupRequired ? (
              <>
                <div>
                  <p className="font-semibold text-slate-900">נדרשת השלמת הגדרת נתוני הארגון</p>
                  <p className="mt-1 leading-6">
                    מבנה מסד הנתונים עדיין לא עודכן עבור תיקי הארגון. יש לפנות למנהל/ת המערכת כדי להשלים את עדכון מסד הנתונים. לאחר השלמתו, אפשר לטעון מחדש את התיק.
                  </p>
                </div>
                <Button type="button" variant="outline" onClick={() => void loadWorkspace()} data-testid="button-retry-organization-child-setup">
                  טעינה מחדש
                </Button>
              </>
            ) : authorizationDenied
              ? "אין לך הרשאה לצפות בתיק הילד/ה בארגון שנבחר."
              : error || "הילד/ה לא נמצא/ה או שאינך משויך/ת אליו/אליה."}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-4 pb-[calc(7rem+env(safe-area-inset-bottom))] md:pb-20" dir="rtl">
      <ChildProfileHeader
        name={child.name}
        subtitle={[
          workspace?.organization?.name || "ארגון",
          currentProfession || (workspace?.currentUserRole === "manager" ? "מנהלת ארגון" : "חבר/ת צוות"),
          canRecordSession ? "הרשאת תיעוד" : "צפייה בלבד",
        ].join(" · ")}
        backLabel="חזרה לתיקיית הארגון"
        onBack={() => navigate("/organization")}
        testId="organization-child-profile-header"
        actions={
          <>
            {canRecordSession && (
              <Button
                type="button"
                className="min-h-10 gap-1.5 px-3 text-xs sm:text-sm"
                onClick={() => openOrganizationSession()}
                data-testid="button-organization-quick-session"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                מפגש חדש
              </Button>
            )}
            <DropdownMenu dir="rtl">
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" className="h-9 shrink-0 gap-1 rounded-lg px-2.5 text-xs font-semibold" aria-label="פעולות" data-testid="button-organization-profile-menu">
                  פעולות
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-56">
                {canEditChildDetails && organizationId && (
                  <DropdownMenuItem onSelect={() => setEditChildDetailsOpen(true)} data-testid="menu-edit-organization-child">
                    עריכת פרטי ילד/ה
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={openProfessionalProfile} disabled={!actions.canEditOwnProfile} data-testid="menu-item-organization-professional-profile">
                  עריכת פרופיל מקצועי
                </DropdownMenuItem>
                {ecologicalAvailable && (
                  <DropdownMenuItem onSelect={isTeacherProfile ? openEcologicalProfile : openEcologicalSection} data-testid="menu-item-organization-ecological">
                    תל״א אקולוגית
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={openOrganizationIep} data-testid="menu-item-organization-personal-iep">
                  תל״א וסיכומים
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={openOrganizationObservations} data-testid="menu-item-organization-observations">
                  תצפיות
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={openOrganizationTeam} data-testid="menu-item-organization-team-notes">
                  צוות והערות
                </DropdownMenuItem>
                {!canRecordSession && (
                  <DropdownMenuItem onSelect={() => openOrganizationSession()} data-testid="menu-organization-view-session">
                    טופס מפגש לצפייה
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => setParentConversationOpen(true)} data-testid="menu-organization-parent-conversation">
                  שיחת הורים
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
      {canEditChildDetails && organizationId && (
        <OrganizationEditChildDetailsDialog
          child={child}
          organizationId={organizationId}
          onSaved={loadWorkspace}
          open={editChildDetailsOpen}
          onOpenChange={setEditChildDetailsOpen}
          hideTrigger
        />
      )}
      <OrganizationParentConversationDialog
        childId={id!}
        childName={child.name}
        organizationId={organizationId}
        canEdit={canRecordSession}
        onSaved={loadWorkspace}
        open={parentConversationOpen}
        onOpenChange={setParentConversationOpen}
        hideTrigger
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} dir="rtl" className="w-full min-w-0 space-y-4" data-testid="organization-child-record-tabs">
        <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-30 -mx-1 rounded-xl bg-[#f5f8f6]/95 px-1 py-1.5 shadow-sm backdrop-blur-sm xl:top-0">
          <ChildProfileTabSwitcher
            ariaLabel="בחירת תוכן בתיק"
            testId="organization-child-section-picker"
            layout="single-row"
            activeTab={activeTab}
            onSelect={setActiveTab}
            items={[
              { id: "sessions", label: "מפגשים", icon: <ClipboardList className="h-4 w-4" />, testId: "organization-tab-sessions" },
              { id: "programs", label: "תוכניות", icon: <Target className="h-4 w-4" />, testId: "organization-tab-programs" },
              { id: "documents", label: "מסמכים", icon: <FileDown className="h-4 w-4" />, testId: "organization-tab-documents" },
              { id: "team", label: "צוות ומידע", icon: <Users className="h-4 w-4" />, testId: "organization-tab-team" },
            ]}
          />
        </div>

        <TabsContent value="sessions" hidden={activeTab !== "sessions"} className="space-y-8 outline-none" forceMount data-testid="organization-sessions-tab">
          {canRecordSession && organizationId && child && (
            <AdaptiveSessionLogWorkspace
              scope="organization"
              compact
              organizationId={organizationId}
              childId={id!}
              childName={child.name}
              profession={currentProfession || ""}
              approvedGoals={adaptiveApprovedGoals}
              worksheetAge={typeof child.age === "number" ? child.age : undefined}
              worksheetProfileComplete={adaptiveClinicalProfile?.isComplete === true}
            />
          )}
          <div className="grid gap-6">
            <Card className="border-none bg-white shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg"><CalendarDays className="h-5 w-5 text-primary" />מפגשים שתועדו</CardTitle>
                <p className="text-sm text-slate-500" data-testid="organization-session-visibility-note">
                  {canReviewAllNotes ? "מוצגים מפגשי הצוות בתיק." : "מוצגים רק המפגשים שתיעדת."}
                </p>
              </CardHeader>
              <CardContent>
                {sessions.length === 0 ? <p className="text-sm text-slate-500">עדיין לא תועדו מפגשים בתיק הזה.</p> : (
                  <div className="space-y-3">
                    {sessions.map((session) => {
                      const questionnaire = sessionQuestionnaire(session.formData);
                      return (
                        <div
                          key={session.id}
                          id={`organization-session-${session.id}`}
                          tabIndex={-1}
                          className={`rounded-xl border border-slate-100 bg-slate-50 p-4 ${searchParams.get("sessionId") === session.id ? "ring-2 ring-primary ring-offset-2" : ""}`}
                          data-testid={`organization-session-${session.id}`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <p className="font-semibold text-slate-900">{session.type}</p>
                            <span className="flex items-center gap-1 text-xs text-slate-500"><CalendarDays className="h-3.5 w-3.5" />{session.date}</span>
                          </div>
                          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{session.note}</p>
                          {questionnaire && (
                            <div className="mt-3 space-y-2 rounded-lg border border-primary/10 bg-white p-3" data-testid={`organization-session-questionnaire-${session.id}`}>
                              <p className="text-xs font-semibold text-primary">{questionnaire.title}</p>
                              {questionnaire.answerRows.map((answer) => (
                                <p key={answer.id} className="text-xs leading-5 text-slate-600"><span className="font-semibold text-slate-800">{answer.label}: </span>{answer.value}</p>
                              ))}
                              {questionnaire.goals.length > 0 && (
                                <div className="text-xs leading-5 text-slate-600">
                                  <p className="font-semibold text-slate-800">מטרות שעבדו עליהן</p>
                                  <ul className="mr-4 list-disc">{questionnaire.goals.map((goal) => <li key={goal.id}>{goal.description}</li>)}</ul>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="programs" hidden={activeTab !== "programs"} className="space-y-4 outline-none" forceMount data-testid="organization-programs-tab">
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-white p-1" role="tablist" aria-label="בחירת תוכנית ארגונית">
            {[
              { id: "organization_iep", label: "תל״א ארגונית" },
              { id: "annual", label: "תוכנית שנתית" },
              { id: "ecological", label: "תל״א אקולוגית" },
            ].map((item) => {
              const disabled = (item.id === "annual" && !canRecordSession) || (item.id === "ecological" && !ecologicalAvailable);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={programTab === item.id}
                  aria-disabled={disabled}
                  disabled={disabled}
                  title={disabled ? item.id === "annual" ? "התוכנית השנתית זמינה למי שמורשה לתעד בתיק" : "התוכנית האקולוגית אינה מופעלת בארגון זה" : undefined}
                  onClick={() => setProgramTab(item.id)}
                  className={`min-h-11 rounded-lg px-1 text-[11px] font-semibold sm:text-sm ${programTab === item.id ? "bg-[#e8f1ed] text-[#315c50] shadow-sm" : "text-slate-600 hover:bg-slate-50"} disabled:cursor-not-allowed disabled:opacity-45`}
                  data-testid={`organization-program-tab-${item.id}`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <div id="organization-iep-tab" hidden={programTab !== "organization_iep"} className="scroll-mt-24" data-testid="organization-iep-tab">
            <OrganizationIepPanel
              childId={id!}
              childName={child.name}
              childAge={child.age ?? null}
              settingType={child.educationalSettingType ?? null}
              organizationId={organizationId}
              ieps={workspace?.ieps || []}
              goalOptions={childGoals}
              currentUserId={workspace?.currentUserId}
              clinicalProfiles={clinicalIepProfiles}
              clinicalProfileSetupRequired={workspace?.clinicalProfileSetupRequired}
              canManage={canManageIep}
              onSaved={loadWorkspace}
            />
          </div>
          {canRecordSession && organizationId && (
            <div hidden={programTab !== "annual"} data-testid="organization-annual-plan-tab">
              <AnnualWorkPlanWorkspace
              compactHeader
              scope="organization"
              organizationId={organizationId}
              childId={child.id}
              childName={child.name}
              profession={currentProfession || ""}
              ageBand={typeof child.age === "number" ? `גיל ${child.age}` : ""}
              approvedGoals={adaptiveApprovedGoals}
              approvedGoalsReady={!loading}
              canGenerate={canRecordSession}
              professionMismatchDetected={currentProfileProfessionMismatch}
              organizationClinicalProfile={adaptiveClinicalProfile}
              organizationChildAge={child.age}
              onCompleteProfile={openProfessionalProfile}
              onOpenOrgClinicalProfile={actions.canEditOwnProfile ? openProfessionalProfile : undefined}
              />
            </div>
          )}
          {ecologicalAvailable && organizationId && (
            <OrganizationCapabilityBoundary organizationId={organizationId} policy={workspace?.capabilities} capability="ecological_iep">
              <section id="organization-ecological-iep" hidden={programTab !== "ecological"} aria-labelledby="organization-ecological-iep-title" className="scroll-mt-24 space-y-3" data-testid="section-organization-ecological-iep">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="organization-ecological-iep-title" className="text-lg font-bold">תל״א אקולוגית</h2>
                  {isTeacherProfile && <Button type="button" className="min-h-11" onClick={openEcologicalProfile} data-testid="button-organization-teacher-profile">הפרופיל שלי · גננת</Button>}
                </div>
                <OrganizationEcologicalPanel organizationId={organizationId} childId={id!} childName={child.name} />
              </section>
            </OrganizationCapabilityBoundary>
          )}
        </TabsContent>

        <TabsContent value="documents" hidden={activeTab !== "documents"} className="space-y-4 outline-none" forceMount data-testid="organization-documents-tab">
          <OrganizationReportsPanel
            childId={id!}
            childName={child.name}
            organizationId={organizationId}
            canGenerate={canRecordSession}
            documentedSessionCount={documentedSessionCount}
            sessionCountLoading={sessionCountLoading}
          />
        </TabsContent>

        <TabsContent value="team" hidden={activeTab !== "team"} className="space-y-4 outline-none" forceMount data-testid="organization-team-tab">
          {!canEditChildDetails && (
            <p className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-600" data-testid="organization-child-identity-note">
              עדכון פרטי זיהוי וגיל מתבצע דרך מנהל/ת הארגון
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-3" data-testid="organization-child-summary">
            <Card className="border-none bg-white shadow-sm"><CardContent className="p-3 text-center"><p className="text-xl font-bold text-slate-900">{sessions.length}</p><p className="text-xs text-slate-500">מפגשים</p></CardContent></Card>
            <Card className="border-none bg-white shadow-sm"><CardContent className="p-3 text-center"><p className="text-xl font-bold text-slate-900" data-testid="organization-agreed-goals-count">{displayedAgreedGoalsCount}</p><p className="text-xs text-slate-500">מטרות</p></CardContent></Card>
            <Card className="border-none bg-white shadow-sm"><CardContent className="p-3 text-center"><p className="text-xl font-bold text-slate-900">{careTeam.length}</p><p className="text-xs text-slate-500">מטפלים</p></CardContent></Card>
          </div>
          <Card className="border-none bg-white shadow-sm" data-testid="organization-team-goals">
            <CardHeader className="p-4 pb-2"><CardTitle className="text-sm font-bold text-slate-800">מטרות והתקדמות צוותית</CardTitle></CardHeader>
            <CardContent className="space-y-4 p-4 pt-0">
              <AgreedGoalsSummary
                goals={agreedGoals}
                unavailable={Boolean(workspace?.agreedGoalsUnavailable && agreedGoals.length === 0)}
                goalStatuses={agreedGoalStatuses}
                lastPracticedAt={lastPracticedAt}
                showTeamFilter={careTeam.length > 1}
                currentProfession={currentProfession}
                teamFilterMode={agreedGoalsFilter}
                onTeamFilterModeChange={setAgreedGoalsFilter}
                onQuickRecordGoal={canRecordSession ? openOrganizationSession : undefined}
              />
              <GoalSessionProgress goals={agreedGoals} sessions={sessions} mode="organization" />
              <div className={canRecordSession ? "rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900" : "rounded-lg bg-amber-50 p-3 text-sm text-amber-900"} data-testid="organization-child-actions">
                {canRecordSession
                  ? "יש לך הרשאה לתעד בתיק הזה."
                  : actions.canRecordSession && !currentSessionProfession
                    ? "השיוך פעיל, אך צריך להגדיר מקצוע בפרופיל לפני תיעוד."
                    : isManagerReview
                      ? "צפייה של מנהל/ת בתיק של מטפל/ת אחר/ת."
                      : "התיק זמין לצפייה בלבד."}
              </div>
            </CardContent>
          </Card>
          <p className="text-xs leading-5 text-slate-500">המפגשים, המטרות והמסמכים כאן שייכים לתיק הארגוני ונשארים נפרדים מהתיק הפרטי.</p>
          <Accordion type="single" collapsible value={moreSection} onValueChange={setMoreSection} className="space-y-3">
            <AccordionItem id="organization-more-profile" value="profile" className="scroll-mt-24 rounded-xl border bg-white px-4 shadow-sm" data-testid="organization-more-profile">
              <AccordionTrigger data-testid="organization-more-profile-trigger" className="text-right font-semibold hover:no-underline">
                הפרופיל המקצועי שלי{currentProfession ? ` · ${currentProfession}` : ""}
              </AccordionTrigger>
              <AccordionContent className="pb-4">
                <OrganizationClinicalProfileEditor
                  childId={id!}
                  organizationId={organizationId}
                  currentUserId={workspace?.currentUserId}
                  currentUserProfession={currentProfession}
                  organizationProfession={isKindergartenTeacher ? currentProfession : undefined}
                  childAge={child?.age}
                  canEdit={Boolean(actions.canEditOwnProfile)}
                  schemaSetupRequired={workspace?.clinicalProfileSetupRequired}
                  profiles={clinicalProfiles}
                  onSaved={loadWorkspace}
                />
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="observations" className="rounded-xl border bg-white px-4 shadow-sm" data-testid="organization-more-observations">
              <AccordionTrigger data-testid="organization-more-observations-trigger" className="text-right font-semibold hover:no-underline">תצפיות</AccordionTrigger>
              <AccordionContent className="pb-4">
                <OrganizationObservationDialog childId={id!} organizationId={organizationId} currentUserId={workspace?.currentUserId} observations={workspace?.observations || []} agreedGoals={agreedGoals} canAdd={canAddObservation} onSaved={loadWorkspace} />
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="team" className="rounded-xl border bg-white px-4 shadow-sm" data-testid="organization-care-team">
              <AccordionTrigger data-testid="organization-care-team-trigger" className="text-right font-semibold hover:no-underline">
                הצוות והערות הצוות ({careTeam.length})
              </AccordionTrigger>
              <AccordionContent className="space-y-5 pb-4">
                {careTeam.length === 0 ? (
                  <p className="text-sm text-slate-500">אין כרגע שיבוצי צוות פעילים בתיק הזה.</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {careTeam.map((assignment) => (
                      <div key={assignment.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4" data-testid={`organization-care-team-member-${assignment.therapistId}`}>
                        <p className="font-semibold text-slate-900">{assignment.therapistName || "חבר/ת צוות"}</p>
                        {assignment.profession && <p className="mt-1 text-xs text-slate-500">{assignment.profession}</p>}
                        <div className="mt-3 flex flex-wrap gap-2 text-xs">
                          <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-slate-600">{assignment.organizationRole || "מטפל/ת"}</span>
                          {(assignment.role === "יועצת" || assignment.role === "צפייה בלבד") && <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-slate-600">{assignment.role}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <p className="rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-600" data-testid="organization-lead-therapist-explanation">
                  לכל מטפל/ת תפקיד משלו/ה. תיעוד מפגשים נעשה לפי המקצוע והשיוך הפעיל. תל״א זו משותפת למטפלים המשויכים ולמנהלי הארגון בלבד, ונפרדת מהתיק הפרטי.
                </p>
                <Card className="border-none bg-white shadow-none">
                  <CardHeader className="px-0 pt-0">
                    <CardTitle className="flex items-center gap-2 text-lg"><MessageSquareText className="h-5 w-5 text-primary" />הערות צוות</CardTitle>
                    <p className="text-sm text-slate-500" data-testid="organization-note-visibility-note">
                      {canReviewAllNotes
                        ? "מוצגות הערות כל המטפלים המשויכים לתיק."
                        : "מוצגות כאן ההערות שכתבת; הערות של מטפלים אחרים אינן מוצגות."}
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-5 px-0 pb-0">
                    {teamNotes.length === 0 ? <p className="text-sm text-slate-500">עדיין לא נוספו הערות צוות לתיק הזה.</p> : <div className="space-y-3">{teamNotes.map((note) => <div key={note.id} className="rounded-xl border border-sky-100 bg-sky-50/60 p-4" data-testid={`organization-team-note-${note.id}`}><div className="flex items-start justify-between gap-3"><p className="font-semibold text-slate-900">הערת צוות</p><span className="text-xs text-slate-500">{note.createdAt}</span></div><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{note.body}</p><p className="mt-3 text-xs font-medium text-slate-500">נכתב/ה על ידי: {note.authorName || (note.authorId === workspace?.currentUserId ? workspace.currentUserName : "חבר/ת צוות")}</p></div>)}</div>}
                    <form onSubmit={saveTeamNote} className="space-y-4 border-t border-slate-100 pt-5">
                      <div>
                        <h3 className="font-semibold text-slate-900">{canAddNote ? "הוספת הערת צוות" : "הוספת הערת צוות — אינה זמינה"}</h3>
                        <p className="mt-1 text-sm leading-6 text-slate-500">
                          {canReviewAllNotes
                            ? "הערה זו תתווסף להיסטוריית הערות הצוות של הארגון."
                            : "ההערה תישמר בתיק ותהיה גלויה לך ולמנהלי הארגון בלבד."}
                        </p>
                      </div>
                      {!canAddNote && <div role="status" data-testid="organization-team-note-read-only" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900">רק משתמש/ת עם הרשאת הערות ארגונית יכולים להוסיף כאן מידע.</div>}
                      {teamNoteError && <div role="alert" data-testid="organization-team-note-save-error" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{teamNoteError}</div>}
                      <div className="space-y-2"><Label htmlFor="organization-team-note">תוכן הערת הצוות</Label><textarea id="organization-team-note" className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={teamNote} onChange={(event) => setTeamNote(event.target.value)} placeholder="מה חשוב שכל הצוות יידע?" required disabled={!canAddNote} data-testid="textarea-organization-team-note" /></div>
                      <Button type="submit" className="w-full" disabled={!canAddNote || savingTeamNote || !teamNote.trim()} data-testid="button-save-organization-team-note">{savingTeamNote ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Check className="ml-2 h-4 w-4" />}שמירת הערת צוות</Button>
                    </form>
                  </CardContent>
                </Card>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </TabsContent>
      </Tabs>

      <Dialog
        open={sessionFormOpen}
        onOpenChange={(nextOpen) => {
          setSessionFormOpen(nextOpen);
          if (!nextOpen) {
            setQuickSessionGoal(null);
            setSessionPrefill(null);
          }
        }}
      >
        <DialogContent dir="rtl" className="organization-session-dialog max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{canRecordSession ? "תיעוד מפגש חדש" : "צפייה בטופס מפגש"}</DialogTitle>
            <DialogDescription>
              {canRecordSession
                ? "מלאי את פרטי המפגש; התיעוד יישמר בתיק הארגוני."
                : "הטופס מוצג לקריאה בלבד בהתאם להרשאות התיק."}
            </DialogDescription>
          </DialogHeader>
          <div className="mb-2 flex justify-end">
            <DialogClose asChild>
              <Button type="button" variant="outline" data-testid="button-close-organization-session-form">
                סגירה
              </Button>
            </DialogClose>
          </div>
          <OrganizationSessionForm
            childId={id!}
            childName={child.name}
            organizationId={organizationId}
            defaultProfession={currentProfession}
            defaultType={currentSessionProfession}
            iepGoals={agreedGoals}
            canRecord={canRecordSession}
            initialDate={sessionPrefill?.date}
            initialTime={sessionPrefill?.time}
            calendarEventId={sessionPrefill?.calendarEventId}
            initialSelectedGoalId={quickSessionGoal?.id}
            initialGoalStatus={quickSessionGoal ? toEditableGoalStatus(agreedGoalStatuses[quickSessionGoal.id]) : undefined}
            lastSessionContext={lastSessionContext}
            onSaved={async () => {
              await loadWorkspace({ background: true });
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}