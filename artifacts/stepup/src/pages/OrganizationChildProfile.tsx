import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, CalendarDays, Check, ClipboardList, Eye, Loader2, MessageSquareText, Users } from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";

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
};

type OrganizationNote = {
  id: string;
  childId: string;
  authorId: string;
  authorName?: string;
  body: string;
  createdAt: string;
};

type OrganizationWorkspace = {
  currentUserId?: string;
  currentUserName?: string;
  currentUserRole?: "admin" | "manager" | "therapist" | "member";
  childActions?: {
    canRecordSession?: boolean;
    canAddNote?: boolean;
  };
  organization?: { id: string; name: string; type?: string | null };
  children?: OrganizationChild[];
  sessions?: OrganizationSession[];
  notes?: OrganizationNote[];
};

export default function OrganizationChildProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const organizationId = searchParams.get("organization_id") || undefined;
  const [workspace, setWorkspace] = useState<OrganizationWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingSession, setSavingSession] = useState(false);
  const [savingTeamNote, setSavingTeamNote] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [teamNoteError, setTeamNoteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [authorizationDenied, setAuthorizationDenied] = useState(false);
  const [type, setType] = useState("ריפוי בעיסוק");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [sessionNote, setSessionNote] = useState("");
  const [teamNote, setTeamNote] = useState("");

  const loadWorkspace = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    const result = await invokeApi(
      "school-clinic/workspace",
      {},
      { method: "GET", query: { organization_id: organizationId, child_id: id } },
    );
    if (result.error || result.data?.error) {
      setError(result.data?.error || result.error?.message || "לא ניתן לטעון את תיק הילד/ה");
      setAuthorizationDenied(result.error?.status === 401 || result.error?.status === 403);
      setLoading(false);
      return;
    }
    setWorkspace(result.data);
    setError(null);
    setAuthorizationDenied(false);
    setLoading(false);
  }, [id, organizationId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const child = useMemo(
    () => workspace?.children?.find((item) => item.id === id) || null,
    [workspace, id],
  );
  const sessions = useMemo(
    () => (workspace?.sessions || []).filter((session) => session.childId === id),
    [workspace, id],
  );
  const teamNotes = useMemo(
    () => (workspace?.notes || []).filter((teamNote) => teamNote.childId === id),
    [workspace, id],
  );
  const careTeam = useMemo(
    () => (child?.assignments || []).filter((assignment) => assignment.status === "פעילה"),
    [child],
  );
  const canRecordSession = Boolean(workspace?.childActions?.canRecordSession);
  const canAddTeamNote = Boolean(workspace?.childActions?.canAddNote);
  const isManagerReview = workspace?.currentUserRole === "manager" && !canRecordSession;

  const saveSession = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!id || !sessionNote.trim() || savingSession || !canRecordSession) return;
    setSavingSession(true);
    setSaveError(null);
    const result = await invokeApi(
      `school-clinic/children/${id}/sessions`,
      { type, date, note: sessionNote.trim() },
      { organizationId },
    );
    if (result.error || result.data?.error) {
      const message = result.data?.error || result.error?.message || "לא ניתן לשמור את המפגש";
      setSaveError(`שמירת המפגש נכשלה: ${message}. הפרטים נשמרו, ואפשר לתקן ולנסות שוב.`);
      showError(message);
      setSavingSession(false);
      return;
    }
    setSessionNote("");
    setSaveError(null);
    setSavingSession(false);
    await loadWorkspace();
    showSuccess("המפגש נשמר בתיק הילד/ה");
  };

  const saveTeamNote = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!id || !teamNote.trim() || savingTeamNote || !canAddTeamNote) return;
    setSavingTeamNote(true);
    setTeamNoteError(null);
    const result = await invokeApi(
      `school-clinic/children/${id}/notes`,
      { body: teamNote.trim() },
      { organizationId },
    );
    if (result.error || result.data?.error) {
      const message = result.data?.error || result.error?.message || "לא ניתן לשמור את הערת הצוות";
      setTeamNoteError(`שמירת הערת הצוות נכשלה: ${message}. הפרטים נשמרו, ואפשר לתקן ולנסות שוב.`);
      showError(message);
      setSavingTeamNote(false);
      return;
    }
    setTeamNote("");
    setTeamNoteError(null);
    setSavingTeamNote(false);
    await loadWorkspace();
    showSuccess("הערת הצוות נשמרה בתיק הילד/ה");
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-slate-500" dir="rtl">
        <Loader2 className="h-5 w-5 animate-spin" />
        טוען את תיק הילד/ה...
      </div>
    );
  }

  if (error || !child) {
    return (
      <div className="space-y-4" dir="rtl">
        <Button type="button" variant="outline" onClick={() => navigate("/organization")}>
          <ArrowRight className="ml-2 h-4 w-4" />
          חזרה לארגונים
        </Button>
        <Card
          className="border-none bg-white shadow-sm"
          data-testid={authorizationDenied ? "organization-child-authorization-error" : "organization-child-error"}
        >
          <CardContent className="p-6 text-sm text-slate-600">
            {authorizationDenied
              ? "אין לך הרשאה לצפות בתיק הילד/ה בארגון שנבחר."
              : error || "הילד/ה לא נמצא/ה או שאינך משויך/ת אליו/אליה."}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-6" dir="rtl">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Button type="button" variant="ghost" className="mb-2 -mr-3" onClick={() => navigate("/organization")}>
            <ArrowRight className="ml-2 h-4 w-4" />
            חזרה לתיקיית הארגון
          </Button>
          <p className="text-sm font-semibold text-primary">מטופל/ת דרך ארגון</p>
          <h1 className="text-2xl font-bold text-slate-900">{child.name}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {workspace?.organization?.name || "הארגון"} · תיק טיפולי ארגוני
          </p>
        </div>
        <div className="rounded-xl bg-primary/10 px-4 py-3 text-sm text-primary">
          <div className="flex items-center gap-2 font-semibold">
            <Users className="h-4 w-4" />
            {child.age ? `${child.age} שנים` : "גיל לא צוין"}
          </div>
          {child.className ? <p className="mt-1 text-xs">{child.className}</p> : null}
        </div>
      </header>

      <Card
        className={canRecordSession
          ? "border-emerald-200 bg-emerald-50 shadow-sm"
          : "border-amber-200 bg-amber-50 shadow-sm"}
        data-testid="organization-child-actions"
      >
        <CardContent className="flex items-start gap-3 p-4">
          <Eye className={`mt-0.5 h-5 w-5 shrink-0 ${canRecordSession ? "text-emerald-700" : "text-amber-700"}`} />
          <div className="text-sm leading-6">
            {canRecordSession ? (
              <>
                <p className="font-semibold text-emerald-900">יש לך הרשאה לתעד מפגשים בתיק הזה.</p>
                <p className="text-emerald-800">השיוך הפעיל שלך יירשם כמטפל/ת של המפגש.</p>
              </>
            ) : (
              <>
                <p className="font-semibold text-amber-900">
                  {isManagerReview ? "צפייה של מנהל/ת הארגון בתיק של מטפל/ת אחר/ת." : "התיק זמין לצפייה בלבד."}
                </p>
                <p className="text-amber-800">
                  תיעוד מפגש אפשרי רק למטפל/ת עם שיוך פעיל לילד/ה הזה/הזו. יש לבקש ממנהל/ת הארגון לעדכן את השיוך לפני התיעוד.
                </p>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="border-none bg-white shadow-sm" data-testid="organization-care-team">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Users className="h-5 w-5 text-primary" />
            הצוות המטפל המשויך
          </CardTitle>
        </CardHeader>
        <CardContent>
          {careTeam.length === 0 ? (
            <p className="text-sm text-slate-500">אין כרגע שיבוצי צוות פעילים בתיק הזה.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {careTeam.map((assignment) => (
                <div
                  key={assignment.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-4"
                  data-testid={`organization-care-team-member-${assignment.therapistId}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {assignment.therapistName || "חבר/ת צוות"}
                      </p>
                      {assignment.profession ? (
                        <p className="mt-1 text-xs text-slate-500">{assignment.profession}</p>
                      ) : null}
                    </div>
                    {assignment.isPrimary || assignment.role === "מובילה" ? (
                      <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                        מטפל/ת מוביל/ה
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-slate-600">
                      {assignment.organizationRole || "מטפל/ת"}
                    </span>
                    {!assignment.isPrimary && assignment.role !== "מובילה" ? (
                      <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-slate-600">
                        {assignment.role}
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(320px,.85fr)]">
        <Card className="border-none bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <MessageSquareText className="h-5 w-5 text-primary" />
              הערות צוות
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {teamNotes.length === 0 ? (
              <p className="text-sm text-slate-500">עדיין לא נוספו הערות צוות לתיק הזה.</p>
            ) : (
              <div className="space-y-3">
                {teamNotes.map((teamNote) => (
                  <div
                    key={teamNote.id}
                    className="rounded-xl border border-sky-100 bg-sky-50/60 p-4"
                    data-testid={`organization-team-note-${teamNote.id}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-semibold text-slate-900">הערת צוות</p>
                      <span className="text-xs text-slate-500">{teamNote.createdAt}</span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{teamNote.body}</p>
                    <p className="mt-3 text-xs font-medium text-slate-500">
                      נכתב/ה על ידי: {teamNote.authorName || (teamNote.authorId === workspace?.currentUserId ? workspace.currentUserName : "חבר/ת צוות")}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={saveTeamNote} className="space-y-4 border-t border-slate-100 pt-5">
              <div>
                <h3 className="font-semibold text-slate-900">
                  {canAddTeamNote ? "הוספת הערת צוות" : "הוספת הערת צוות — אינה זמינה"}
                </h3>
                <p className="mt-1 text-sm leading-6 text-slate-500">
                  הערה זו מיועדת לעדכון הצוות ואינה נרשמת כתיעוד של מפגש טיפולי.
                </p>
              </div>
              {!canAddTeamNote ? (
                <div
                  role="status"
                  data-testid="organization-team-note-read-only"
                  className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900"
                >
                  רק מטפל/ת עם שיוך פעיל או מנהל/ת הארגון יכולים להוסיף הערת צוות.
                </div>
              ) : null}
              {teamNoteError ? (
                <div
                  role="alert"
                  data-testid="organization-team-note-save-error"
                  className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                >
                  {teamNoteError}
                </div>
              ) : null}
              <div className="space-y-2">
                <Label htmlFor="organization-team-note">תוכן הערת הצוות</Label>
                <textarea
                  id="organization-team-note"
                  className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={teamNote}
                  onChange={(event) => setTeamNote(event.target.value)}
                  placeholder="מה חשוב שכל הצוות יידע?"
                  required
                  disabled={!canAddTeamNote}
                  data-testid="textarea-organization-team-note"
                />
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={!canAddTeamNote || savingTeamNote || !teamNote.trim()}
                data-testid="button-save-organization-team-note"
              >
                {savingTeamNote ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Check className="ml-2 h-4 w-4" />}
                שמירת הערת צוות
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="border-none bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ClipboardList className="h-5 w-5 text-primary" />
              תיעוד מפגשים
            </CardTitle>
          </CardHeader>
          <CardContent>
            {sessions.length === 0 ? (
              <p className="text-sm text-slate-500">עדיין לא תועדו מפגשים בתיק הזה.</p>
            ) : (
              <div className="space-y-3">
                {sessions.map((session) => (
                  <div key={session.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-semibold text-slate-900">{session.type}</p>
                      <span className="flex items-center gap-1 text-xs text-slate-500">
                        <CalendarDays className="h-3.5 w-3.5" />
                        {session.date}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{session.note}</p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-none bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg">
              {canRecordSession ? "תיעוד מפגש חדש" : "תיעוד מפגש — זמין למטפל/ת משויך/ת בלבד"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveSession} className="space-y-4">
              {!canRecordSession ? (
                <div
                  role="status"
                  data-testid="organization-session-read-only"
                  className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900"
                >
                  לא ניתן לשמור מפגש מהתיק הזה. לאחר שיוך פעיל של מטפל/ת, אפשר יהיה לתעד כאן.
                </div>
              ) : null}
              {saveError ? (
                <div
                  role="alert"
                  data-testid="organization-session-save-error"
                  className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                >
                  {saveError}
                </div>
              ) : null}
              <div className="space-y-2">
                <Label htmlFor="organization-session-type">סוג מפגש</Label>
                <select id="organization-session-type" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={type} onChange={(event) => setType(event.target.value)} disabled={!canRecordSession} data-testid="select-organization-session-type">
                  <option>ריפוי בעיסוק</option>
                  <option>קלינאות תקשורת</option>
                  <option>פיזיותרפיה</option>
                  <option>פגישה עם הורה</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="organization-session-date">תאריך</Label>
                <Input id="organization-session-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} required disabled={!canRecordSession} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="organization-session-note">סיכום המפגש</Label>
                <textarea id="organization-session-note" className="min-h-32 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={sessionNote} onChange={(event) => setSessionNote(event.target.value)} placeholder="מה תרגלתם ומה חשוב שהצוות יידע?" required disabled={!canRecordSession} data-testid="textarea-organization-session-note" />
              </div>
              <Button type="submit" className="w-full" disabled={!canRecordSession || savingSession || !sessionNote.trim()} data-testid="button-save-organization-session">
                {savingSession ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Check className="ml-2 h-4 w-4" />}
                שמירת מפגש
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}