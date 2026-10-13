import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CalendarDays, Check, Eye, Loader2, MessageSquareText, Users } from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { getProfessionSessionForm } from "@/utils/profession-session-form-schema";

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
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const organizationId = searchParams.get("organization_id") || undefined;
  const [workspace, setWorkspace] = useState<OrganizationWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authorizationDenied, setAuthorizationDenied] = useState(false);
  const [schemaSetupRequired, setSchemaSetupRequired] = useState(false);
  const [savingTeamNote, setSavingTeamNote] = useState(false);
  const [teamNote, setTeamNote] = useState("");
  const [teamNoteError, setTeamNoteError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("sessions");
  const [sessionFormOpen, setSessionFormOpen] = useState(false);
  const initializedTabContext = useRef<string | null>(null);

  const loadWorkspace = useCallback(async (options: { background?: boolean } = {}) => {
    if (!id) return;
    const background = options.background === true;
    if (!background) setLoading(true);
    const result = await invokeApi("school-clinic/workspace", {}, {
      method: "GET",
      query: { organization_id: organizationId, child_id: id },
    });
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
    setError(null);
    setAuthorizationDenied(false);
    setSchemaSetupRequired(false);
    if (!background) setLoading(false);
  }, [id, organizationId]);

  useEffect(() => { void loadWorkspace(); }, [loadWorkspace]);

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
  const childGoals = useMemo(() => (workspace?.goals || []).filter((goal) => goal.childId === id), [workspace, id]);
  const teamNotes = useMemo(() => (workspace?.notes || []).filter((note) => note.childId === id), [workspace, id]);
  const careTeam = useMemo(() => (child?.assignments || []).filter((assignment) => assignment.status === "פעילה"), [child]);
  const clinicalProfiles = workspace?.clinicalProfiles || [];
  const currentProfession = workspace?.currentUserProfession
    || careTeam.find((assignment) => assignment.therapistId === workspace?.currentUserId)?.profession;
  const currentSessionProfession = getProfessionSessionForm(currentProfession)?.profession;
  const iepGoals = useMemo(() => {
    const active = (workspace?.ieps || []).find((iep) => iep.isActive) || workspace?.ieps?.[0];
    return (active?.content?.goals || []).filter((goal) => goal.description).map((goal, index) => ({
      id: `iep-goal-${index}-${goal.description}`,
      description: goal.description,
    }));
  }, [workspace]);
  const actions = workspace?.childActions || {};
  const canRecordSession = Boolean(actions.canRecordSession && currentSessionProfession);
  const canAddNote = Boolean(actions.canAddNote);
  const canAddObservation = Boolean(actions.canAddObservation);
  const canManageIep = Boolean(actions.canManageIep);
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
    <div className="min-w-0 space-y-8 pb-20" dir="rtl">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center md:gap-4">
        <Button type="button" variant="ghost" className="gap-2 -mr-2 text-xs md:text-sm" onClick={() => navigate("/organization")} data-testid="button-back-to-organization">
          <ArrowRight className="h-4 w-4" />
          חזרה לתיקיית הארגון
        </Button>
      </div>

      <Card className="border-none bg-white shadow-sm" data-testid="organization-child-quick-actions">
        <CardContent className="space-y-3 p-4 md:p-5">
          <h2 className="text-sm font-bold text-slate-700">פעולות מהירות בתיק</h2>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 xl:grid-cols-5">
            <div className="min-w-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center [&_button]:whitespace-normal [&_button]:px-2 [&_button]:text-center">
              <Button
                type="button"
                className="h-auto min-h-11 w-full whitespace-normal px-2 text-center"
                onClick={() => {
                  setActiveTab("sessions");
                  setSessionFormOpen(true);
                }}
                data-testid="button-organization-quick-session"
              >
                {canRecordSession ? "מפגש חדש" : "טופס מפגש לצפייה"}
              </Button>
            </div>
            <div className="min-w-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center [&_button]:whitespace-normal [&_button]:px-2 [&_button]:text-center">
              <Button
                type="button"
                variant="outline"
                className="h-auto min-h-11 w-full whitespace-normal px-2 text-center"
                onClick={() => setActiveTab("observations")}
                data-testid="button-organization-quick-observations"
              >
                תצפיות
              </Button>
            </div>
            <div className="min-w-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center [&_button]:whitespace-normal [&_button]:px-2 [&_button]:text-center">
              <Button
                type="button"
                variant="outline"
                className="h-auto min-h-11 w-full whitespace-normal px-2 text-center"
                disabled={!actions.canEditOwnProfile}
                onClick={() => setActiveTab("profile")}
                data-testid="button-organization-quick-profile"
              >
                עריכת פרופיל מקצועי
              </Button>
            </div>
            <div className="min-w-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center [&_button]:whitespace-normal [&_button]:px-2 [&_button]:text-center">
              <OrganizationParentConversationDialog
                childId={id!}
                childName={child.name}
                organizationId={organizationId}
                canEdit={canRecordSession}
                onSaved={loadWorkspace}
                trigger={
                  <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal px-2 text-center" data-testid="button-organization-quick-parent-conversation">
                    שיחת הורים
                  </Button>
                }
              />
            </div>
            <div className="min-w-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center [&_button]:whitespace-normal [&_button]:px-2 [&_button]:text-center">
              <Button
                type="button"
                variant="outline"
                className="h-auto min-h-11 w-full whitespace-normal px-2 text-center"
                onClick={() => setActiveTab("iep")}
                data-testid="button-organization-quick-iep"
              >
                תל״א וסיכומים
              </Button>
            </div>
            <div className="min-w-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center [&_button]:whitespace-normal [&_button]:px-2 [&_button]:text-center">
              <Dialog>
                <DialogTrigger asChild>
                  <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal px-2 text-center" data-testid="button-organization-quick-share">
                    שיתוף תל״א בצוות
                  </Button>
                </DialogTrigger>
                <DialogContent dir="rtl">
                  <DialogHeader>
                    <DialogTitle>שיתוף במסגרות הארגון</DialogTitle>
                    <DialogDescription>
                      תל״א ארגונית משותפת למטפלים עם שיוך פעיל ולמנהלי הארגון; היא אינה משותפת עם משתמשים בתיק הפרטי.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-2">
                    {careTeam.length === 0 ? (
                      <p className="text-sm text-slate-500">אין כרגע מטפלים עם שיוך פעיל.</p>
                    ) : careTeam.map((assignment) => (
                      <div key={assignment.id} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
                        <span className="font-medium">{assignment.therapistName || "חבר/ת צוות"}</span>
                        {assignment.profession && <span className="text-slate-500"> · {assignment.profession}</span>}
                      </div>
                    ))}
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3" data-testid="organization-child-summary">
        <Card className="overflow-hidden border-none shadow-sm lg:col-span-2">
          <div className="h-2 bg-primary" />
          <CardContent className="p-4 md:p-6 lg:p-8">
            <div className="flex w-full flex-col items-start gap-4 md:flex-row md:gap-6">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-3xl bg-slate-100 text-xl font-bold text-primary md:h-20 md:w-20 md:text-2xl">
                {child.name.trim().slice(0, 1) || "?"}
              </div>
              <div className="w-full flex-1 space-y-3 md:space-y-4">
                <div>
                  <h1 className="break-words text-xl font-bold text-slate-900 md:text-2xl" data-testid="text-organization-child-name">
                    {child.name}
                  </h1>
                  <p className="text-xs text-slate-500 md:text-sm">
                    {child.age ? `${child.age} שנים` : "גיל לא צוין"}
                    {child.className ? ` · ${child.className}` : ""}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 md:text-sm">
                    {workspace?.organization?.name || "הארגון"} · תיק ארגוני רב-מקצועי
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 md:gap-2">
                  <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-[9px] text-primary md:text-[10px]">
                    <Users className="h-3 w-3 shrink-0" />
                    צוות רב-מקצועי
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-[9px] text-slate-600 md:text-[10px]">
                    תיעוד משותף ומבוקר
                  </span>
                  {child.className && (
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-[9px] text-slate-600 md:text-[10px]">
                      {child.className}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-3 md:space-y-4">
          <Card className="border-none bg-primary text-white shadow-sm" data-testid="organization-child-team-summary">
            <CardHeader className="p-4 pb-2 md:p-6">
              <CardTitle className="flex items-center gap-2 text-xs font-bold md:text-sm">
                <Users className="h-4 w-4" />
                הצוות המטפל בארגון
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 p-4 pt-0 md:space-y-4 md:p-6 md:pt-0">
              <div className="flex items-end justify-between gap-4">
                <p className="text-[10px] text-white/80 md:text-xs">מטפלים עם שיוך פעיל</p>
                <span className="text-2xl font-bold md:text-3xl">{careTeam.length}</span>
              </div>
              <p className="text-[10px] leading-5 text-white/80 md:text-xs">
                תיעוד הצוות נשמר בתיק הארגוני לפי השיוך הפעיל וההרשאות.
              </p>
            </CardContent>
          </Card>

          <Card className={canRecordSession ? "border-emerald-200 bg-emerald-50 shadow-sm" : "border-amber-200 bg-amber-50 shadow-sm"} data-testid="organization-child-actions">
            <CardContent className="flex items-start gap-3 p-4 md:p-5">
              <Eye className={`mt-0.5 h-5 w-5 shrink-0 ${canRecordSession ? "text-emerald-700" : "text-amber-700"}`} />
              <div className="text-sm leading-6">
                {canRecordSession ? (
                  <>
                    <p className="font-semibold text-emerald-900">יש לך הרשאה לתעד בתיק הזה.</p>
                    <p className="text-emerald-800">התיעוד יישמר תחת השיוך הארגוני הפעיל שלך ובמקצוע שמוגדר בפרופיל.</p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-amber-900">
                      {actions.canRecordSession && !currentSessionProfession
                        ? "השיוך פעיל אך המקצוע לא מוגדר בפרופיל."
                        : isManagerReview
                          ? "צפייה של מנהל/ת הארגון בתיק של מטפל/ת אחר/ת."
                          : "התיק זמין לצפייה בלבד עבור המשתמש/ת הנוכחי/ת."}
                    </p>
                    <p className="text-amber-800">
                      {actions.canRecordSession && !currentSessionProfession
                        ? "יש לעדכן את המקצוע בפרופיל לפני תיעוד מפגש או יצירת דוח."
                        : "הרשאות התיעוד נקבעות לפי שיוך פעיל ופעולות התיק שהתקבלו מהשרת."}
                    </p>
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="border-none bg-white shadow-sm" data-testid="organization-care-team">
        <Accordion type="single" collapsible>
          <AccordionItem value="care-team" className="border-none">
            <CardHeader className="py-0">
              <AccordionTrigger
                className="text-right text-lg font-semibold hover:no-underline"
                data-testid="organization-care-team-trigger"
              >
                <span className="flex items-center gap-2"><Users className="h-5 w-5 text-primary" />הצוות המטפל המשויך</span>
              </AccordionTrigger>
            </CardHeader>
            <AccordionContent className="px-6 pb-6">
              {careTeam.length === 0 ? (
                <p className="text-sm text-slate-500">אין כרגע שיבוצי צוות פעילים בתיק הזה.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {careTeam.map((assignment) => (
                    <div key={assignment.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4" data-testid={`organization-care-team-member-${assignment.therapistId}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold text-slate-900">{assignment.therapistName || "חבר/ת צוות"}</p>
                          {assignment.profession && <p className="mt-1 text-xs text-slate-500">{assignment.profession}</p>}
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2 text-xs">
                        <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-slate-600">{assignment.organizationRole || "מטפל/ת"}</span>
                        {(assignment.role === "יועצת" || assignment.role === "צפייה בלבד") && <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-slate-600">{assignment.role}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-600" data-testid="organization-lead-therapist-explanation">
                לילד/ה יכולים להיות כמה מטפלים, ולכל מטפל/ת תפקיד משלו. מטפל/ת מתעד/ת לפי המקצוע שבפרופיל. יועצת וצפייה בלבד יכולים לפתוח את התיק.
              </p>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </Card>

      <Tabs value={activeTab} onValueChange={setActiveTab} dir="rtl" className="w-full min-w-0 space-y-6" data-testid="organization-child-record-tabs">
        <TabsList className="h-12 w-full justify-start overflow-x-auto whitespace-nowrap rounded-2xl bg-slate-100 p-1 scrollbar-none md:inline-flex">
          <TabsTrigger value="sessions" className="flex min-w-max items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold data-[state=active]:bg-white data-[state=active]:shadow-sm md:text-sm">מפגשים</TabsTrigger>
          <TabsTrigger value="iep" className="flex min-w-max items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold data-[state=active]:bg-white data-[state=active]:shadow-sm md:text-sm">תל״א וסיכומים</TabsTrigger>
          <TabsTrigger value="observations" className="flex min-w-max items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold data-[state=active]:bg-white data-[state=active]:shadow-sm md:text-sm">תצפיות</TabsTrigger>
          <TabsTrigger value="profile" className="flex min-w-max items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold data-[state=active]:bg-white data-[state=active]:shadow-sm md:text-sm">פרופיל מקצועי</TabsTrigger>
          <TabsTrigger value="team" className="flex min-w-max items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold data-[state=active]:bg-white data-[state=active]:shadow-sm md:text-sm">צוות</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" hidden={activeTab !== "profile"} className="space-y-6 outline-none" forceMount>
          <OrganizationClinicalProfileEditor
            childId={id!}
            organizationId={organizationId}
            currentUserId={workspace?.currentUserId}
            currentUserProfession={currentProfession}
            canEdit={Boolean(actions.canEditOwnProfile)}
            schemaSetupRequired={workspace?.clinicalProfileSetupRequired}
            profiles={clinicalProfiles}
            onSaved={loadWorkspace}
          />
        </TabsContent>

        <TabsContent value="observations" hidden={activeTab !== "observations"} className="space-y-6 outline-none" forceMount>
          <OrganizationObservationDialog childId={id!} organizationId={organizationId} currentUserId={workspace?.currentUserId} observations={workspace?.observations || []} canAdd={canAddObservation} onSaved={loadWorkspace} />
        </TabsContent>

        <TabsContent value="sessions" hidden={activeTab !== "sessions"} className="space-y-8 outline-none" forceMount>
          <div className="grid gap-6">
            <Card className="border-none bg-white shadow-sm">
              <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><CalendarDays className="h-5 w-5 text-primary" />מפגשים שתועדו</CardTitle></CardHeader>
              <CardContent>
                {sessions.length === 0 ? <p className="text-sm text-slate-500">עדיין לא תועדו מפגשים בתיק הזה.</p> : (
                  <div className="space-y-3">
                    {sessions.map((session) => {
                      const questionnaire = sessionQuestionnaire(session.formData);
                      return (
                        <div key={session.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4" data-testid={`organization-session-${session.id}`}>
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

        <TabsContent value="iep" hidden={activeTab !== "iep"} className="space-y-6 outline-none" forceMount>
          <OrganizationReportsPanel
            childId={id!}
            childName={child.name}
            organizationId={organizationId}
            canGenerate={canRecordSession}
          />
          <OrganizationIepPanel
            childId={id!}
            organizationId={organizationId}
            ieps={workspace?.ieps || []}
            goalOptions={childGoals}
            currentUserId={workspace?.currentUserId}
            clinicalProfiles={clinicalProfiles}
            clinicalProfileSetupRequired={workspace?.clinicalProfileSetupRequired}
            canManage={canManageIep}
            onSaved={loadWorkspace}
          />
        </TabsContent>

        <TabsContent value="team" hidden={activeTab !== "team"} className="space-y-6 outline-none" forceMount>
          <Card className="border-none bg-white shadow-sm"><CardHeader><CardTitle className="flex items-center gap-2 text-lg"><MessageSquareText className="h-5 w-5 text-primary" />הערות צוות</CardTitle></CardHeader><CardContent className="space-y-5">{teamNotes.length === 0 ? <p className="text-sm text-slate-500">עדיין לא נוספו הערות צוות לתיק הזה.</p> : <div className="space-y-3">{teamNotes.map((note) => <div key={note.id} className="rounded-xl border border-sky-100 bg-sky-50/60 p-4" data-testid={`organization-team-note-${note.id}`}><div className="flex items-start justify-between gap-3"><p className="font-semibold text-slate-900">הערת צוות</p><span className="text-xs text-slate-500">{note.createdAt}</span></div><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{note.body}</p><p className="mt-3 text-xs font-medium text-slate-500">נכתב/ה על ידי: {note.authorName || (note.authorId === workspace?.currentUserId ? workspace.currentUserName : "חבר/ת צוות")}</p></div>)}</div>}<form onSubmit={saveTeamNote} className="space-y-4 border-t border-slate-100 pt-5"><div><h3 className="font-semibold text-slate-900">{canAddNote ? "הוספת הערת צוות" : "הוספת הערת צוות — אינה זמינה"}</h3><p className="mt-1 text-sm leading-6 text-slate-500">הערה זו מיועדת לעדכון הצוות ואינה תיעוד של מפגש טיפולי.</p></div>{!canAddNote && <div role="status" data-testid="organization-team-note-read-only" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900">רק משתמש/ת עם הרשאת הערות ארגונית יכולים להוסיף כאן מידע.</div>}{teamNoteError && <div role="alert" data-testid="organization-team-note-save-error" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{teamNoteError}</div>}<div className="space-y-2"><Label htmlFor="organization-team-note">תוכן הערת הצוות</Label><textarea id="organization-team-note" className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={teamNote} onChange={(event) => setTeamNote(event.target.value)} placeholder="מה חשוב שכל הצוות יידע?" required disabled={!canAddNote} data-testid="textarea-organization-team-note" /></div><Button type="submit" className="w-full" disabled={!canAddNote || savingTeamNote || !teamNote.trim()} data-testid="button-save-organization-team-note">{savingTeamNote ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Check className="ml-2 h-4 w-4" />}שמירת הערת צוות</Button></form></CardContent></Card>
        </TabsContent>
      </Tabs>

      <Dialog open={sessionFormOpen} onOpenChange={setSessionFormOpen}>
        <DialogContent dir="rtl" className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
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
            organizationId={organizationId}
            defaultProfession={currentProfession}
            defaultType={currentSessionProfession}
            iepGoals={iepGoals}
            canRecord={canRecordSession}
            onSaved={async () => {
              setSessionFormOpen(false);
              await loadWorkspace();
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}