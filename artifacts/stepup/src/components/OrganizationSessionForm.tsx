import React, { useEffect, useMemo, useState, type FormEvent } from "react";
import { Check, ClipboardList, Loader2, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ProfessionSessionForm } from "@/components/ProfessionSessionForm";
import { AgreedGoalPicker } from "@/components/AgreedGoalPicker";
import { ClinicalQuickTags } from "@/components/ClinicalQuickTags";
import { LastSessionContextHint } from "@/components/LastSessionContextHint";
import { invokeApi } from "@/lib/apiClient";
import { type GoalStatus } from "@/lib/goal-progress";
import type { AgreedGoal } from "@/lib/agreed-goals";
import {
  getProfessionSessionForm,
  getSessionFormFields,
  type ProfessionSessionFormDefinition,
} from "@/utils/profession-session-form-schema";
import { showError, showSuccess } from "@/utils/toast";
import {
  buildParentSessionMessage,
  buildTeamSessionMessage,
  copySessionMessage,
  appendClinicalTag,
  type LastSessionGoalContext,
} from "@/lib/session-loop";

export const ORGANIZATION_SESSION_TYPES = [
  { value: "גננת", label: "גננת", profession: "גננת" },
  { value: "ריפוי בעיסוק", label: "ריפוי בעיסוק", profession: "ריפוי בעיסוק" },
  { value: "קלינאות תקשורת", label: "קלינאות תקשורת", profession: "קלינאות תקשורת" },
  { value: "פיזיותרפיה", label: "פיזיותרפיה", profession: "פיזיותרפיה" },
  { value: "טיפול רגשי", label: "טיפול רגשי", profession: "טיפול רגשי" },
  { value: "ניתוח התנהגות", label: "ניתוח התנהגות", profession: "ניתוח התנהגות" },
  { value: "חינוך מיוחד", label: "חינוך מיוחד", profession: "חינוך מיוחד" },
  { value: "פגישה עם הורה", label: "פגישה עם הורה", profession: null },
  { value: "אחר", label: "אחר", profession: null },
] as const;

type Props = {
  childId: string;
  childName: string;
  organizationId?: string;
  defaultType?: string;
  defaultProfession?: string;
  iepGoals: AgreedGoal[];
  canRecord: boolean;
  onSaved: () => Promise<void> | void;
  initialSelectedGoalId?: string | null;
  initialGoalStatus?: GoalStatus;
  lastSessionContext?: LastSessionGoalContext | null;
  initialDate?: string;
  initialTime?: string;
  calendarEventId?: string;
};

type Answer = string | string[];

const today = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export function OrganizationSessionForm({
  childId,
  childName,
  organizationId,
  defaultType,
  defaultProfession,
  iepGoals,
  canRecord,
  onSaved,
  initialSelectedGoalId,
  initialGoalStatus,
  lastSessionContext,
  initialDate,
  initialTime,
  calendarEventId,
}: Props) {
  const type = getProfessionSessionForm(defaultProfession)?.profession
    || getProfessionSessionForm(defaultType)?.profession
    || "";
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  const [goalStatuses, setGoalStatuses] = useState<Record<string, GoalStatus>>({});
  const [parentSummary, setParentSummary] = useState("");
  const [teamSummary, setTeamSummary] = useState("");
  const [sessionContext, setSessionContext] = useState("profession");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const profession = type || undefined;
  const form = useMemo<ProfessionSessionFormDefinition | null>(
    () => getProfessionSessionForm(profession),
    [profession],
  );

  useEffect(() => {
    setDate(initialDate || today());
    if (!form) {
      setAnswers({});
      const initialGoalIsAvailable = Boolean(
        initialSelectedGoalId && iepGoals.some((goal) => goal.id === initialSelectedGoalId),
      );
      setSelectedGoals(initialGoalIsAvailable ? [initialSelectedGoalId!] : []);
      setGoalStatuses(initialGoalIsAvailable && initialSelectedGoalId
        ? { [initialSelectedGoalId]: initialGoalStatus || "in_progress" }
        : {});
      return;
    }
    const initialAnswers: Record<string, Answer> = {};
    for (const field of getSessionFormFields(form)) {
      if (field.id === "session_time") initialAnswers[field.id] = initialTime || "";
    }
    setAnswers(initialAnswers);
    const initialGoalIsAvailable = Boolean(
      initialSelectedGoalId && iepGoals.some((goal) => goal.id === initialSelectedGoalId),
    );
    setSelectedGoals(initialGoalIsAvailable ? [initialSelectedGoalId!] : []);
    setGoalStatuses(initialGoalIsAvailable && initialSelectedGoalId
      ? { [initialSelectedGoalId]: initialGoalStatus || "in_progress" }
      : {});
    setParentSummary("");
    setTeamSummary("");
  }, [form, initialDate, initialTime, initialSelectedGoalId, initialGoalStatus]);

  const setAnswer = (fieldId: string, value: Answer) => {
    setAnswers((current) => ({ ...current, [fieldId]: value }));
  };

  const toggleGoal = (goalId: string) => {
    const removing = selectedGoals.includes(goalId);
    setSelectedGoals((current) => removing
      ? current.filter((id) => id !== goalId)
      : [...current, goalId]);
    setGoalStatuses((current) => {
      if (!removing) return { ...current, [goalId]: current[goalId] || "in_progress" };
      const next = { ...current };
      delete next[goalId];
      return next;
    });
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!canRecord || saving || !note.trim()) return;
    setSaving(true);
    setError(null);

    const structuredAnswers = Object.fromEntries(
      Object.entries(answers).filter(([, value]) =>
        Array.isArray(value) ? value.length > 0 : Boolean(value),
      ),
    );
    const formData = {
      profession: profession || type,
      formTitle: form?.title || "שאלון מפגש",
      fieldLabels: {
        ...(form
          ? Object.fromEntries(getSessionFormFields(form).map((field) => [field.id, field.label]))
          : {}),
        session_context: "סוג המפגש",
      },
      answers: {
        ...structuredAnswers,
        session_context: sessionContext,
      },
      worked_goals: selectedGoals.map((goalId) => ({
        id: goalId,
        description: iepGoals.find((goal) => goal.id === goalId)?.description || goalId,
        status: goalStatuses[goalId] || "in_progress",
        ...(iepGoals.find((goal) => goal.id === goalId)?.parentGoal
          ? { parent_goal: iepGoals.find((goal) => goal.id === goalId)?.parentGoal }
          : {}),
      })),
    };
    const selectedGoalData = iepGoals
      .filter((goal) => selectedGoals.includes(goal.id))
      .map((goal) => ({
        description: goal.description,
        status: goalStatuses[goal.id] || "in_progress",
      }));
    const result = await invokeApi(
      `school-clinic/children/${childId}/sessions`,
      {
        type,
        date,
        note: note.trim(),
        ...(formData ? { formData } : {}),
        ...(calendarEventId ? { calendarEventId } : {}),
      },
      { organizationId },
    );
    if (result.error || result.data?.error) {
      const message = result.data?.error || result.error?.message || "לא ניתן לשמור את המפגש";
      setError(message);
      showError(message);
      setSaving(false);
      return;
    }
    setParentSummary(buildParentSessionMessage({
      childName,
      goals: selectedGoalData,
      metrics: {},
      sessionDescription: note.trim(),
    }));
    setTeamSummary(buildTeamSessionMessage({
      childName,
      profession: profession || type || "צוות הגן",
      note: note.trim(),
      goals: selectedGoalData,
    }));
    setNote("");
    setAnswers({});
    setSelectedGoals([]);
    setGoalStatuses({});
    setSaving(false);
    await onSaved();
    showSuccess("המפגש נשמר בתיק הילד/ה");
  };

  const copyText = async (value: string, label: string) => {
    try {
      await copySessionMessage(value);
      showSuccess(`${label} הועתק`);
    } catch {
      showError("לא ניתן להעתיק את העדכון. אפשר לסמן ולהעתיק אותו ידנית.");
    }
  };

  const firstProfessionField = form?.sections[0]?.fields.find((field) => field.id === "session_time");
  const hasEmbeddedGoalPicker = Boolean(
    form && getSessionFormFields(form).some((field) => field.goal_progress_status),
  );

  return (
    <form onSubmit={save} className="organization-session-form space-y-5" dir="rtl" data-testid="organization-session-form">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        <ClipboardList className="h-5 w-5 text-primary" />
        <div>
          <h2 className="font-semibold text-slate-900">תיעוד מפגש</h2>
          <p className="text-xs text-slate-500">התיעוד נשמר בתיק הארגוני ונפרד מהערות הצוות.</p>
        </div>
      </div>
      <LastSessionContextHint context={lastSessionContext} />
      {!canRecord && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900" data-testid="organization-session-read-only">
          תיעוד מפגש זמין רק למטפל/ת עם שיוך פעיל או למשתמש/ת שקיבלו הרשאה מפורשת.
        </div>
      )}
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="organization-session-save-error">{error}</div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="organization-session-type">סוג מפגש</Label>
          <select
            id="organization-session-type"
            value={sessionContext}
            onChange={(event) => setSessionContext(event.target.value)}
            disabled={!canRecord || saving}
            className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm font-medium text-slate-700"
            data-testid="select-organization-session-type"
          >
            <option value="profession">מפגש טיפולי לפי מקצוע — {type || "לא הוגדר"}</option>
            <option value="parent_family">פגישה עם הורה / משפחה</option>
            <option value="team_meeting">פגישת צוות</option>
            <option value="other">אחר</option>
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="organization-session-date">תאריך</Label>
          <Input id="organization-session-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} required disabled={!canRecord} data-testid="input-organization-session-date" />
        </div>
      </div>
      {form && (
        <>
          <div className="rounded-xl border border-primary/10 bg-primary/[0.03] p-4">
            <p className="mb-3 text-sm font-semibold text-primary">{form.title}</p>
            <p className="text-xs text-slate-500">{form.framework}</p>
          </div>
          {firstProfessionField && (
            <div className="space-y-2">
              <Label htmlFor="organization-session-time">{firstProfessionField.label}<span className="mr-1 text-primary">*</span></Label>
              <Input id="organization-session-time" type="time" value={String(answers.session_time || "")} onChange={(event) => setAnswer("session_time", event.target.value)} disabled={!canRecord} data-testid="input-organization-session-time" />
            </div>
          )}
          <ProfessionSessionForm
            form={form}
            answers={answers}
            onChange={setAnswer}
            childGoals={iepGoals}
            selectedGoals={selectedGoals}
            goalStatuses={goalStatuses}
            onToggleGoal={toggleGoal}
             onGoalStatusChange={(goalId, status) =>
                setGoalStatuses((current) => status === "not_assessed"
                  ? current
                  : { ...current, [goalId]: status })
             }
            allowNotAssessed={false}
            disabled={!canRecord || saving}
          />
        </>
      )}
      {!hasEmbeddedGoalPicker && (
        <AgreedGoalPicker
          goals={iepGoals}
          selectedIds={selectedGoals}
          onToggle={toggleGoal}
          disabled={!canRecord || saving}
          label="מטרות מוסכמות שתורגלו"
          showStatusControl
           allowNotAssessed={false}
          goalStatuses={goalStatuses}
           onGoalStatusChange={(goalId, status) => {
             if (status !== "not_assessed") {
               setGoalStatuses((current) => ({ ...current, [goalId]: status }));
             }
           }}
        />
      )}
      <div className="space-y-2">
        <Label htmlFor="organization-session-note">סיכום המפגש</Label>
        <ClinicalQuickTags
          onSelect={(tag) => setNote((current) => appendClinicalTag(current, tag))}
          disabled={!canRecord || saving}
        />
        <textarea id="organization-session-note" className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm leading-6" value={note} onChange={(event) => setNote(event.target.value)} placeholder="מה תרגלתם ומה חשוב שהצוות יידע?" required disabled={!canRecord} data-testid="textarea-organization-session-note" />
      </div>
      <div className="sticky bottom-0 z-10 -mx-1 bg-white/95 px-1 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 backdrop-blur">
        <Button type="submit" className="min-h-11 w-full gap-2" disabled={!canRecord || !type || saving || !note.trim()} data-testid="button-save-organization-session">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {saving ? "שומר..." : "שמירת מפגש"}
        </Button>
      </div>
      {(parentSummary || teamSummary) && (
        <section className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4" data-testid="organization-session-summary">
          <div>
            <h3 className="font-semibold text-emerald-950">העדכונים מוכנים לבדיקה</h3>
            <p className="mt-1 text-xs leading-5 text-emerald-900">אפשר לערוך את הנוסח ולהעתיק אותו. דבר לא נשלח אוטומטית.</p>
          </div>
          {parentSummary && (
            <div className="space-y-2 rounded-xl border border-emerald-100 bg-white p-3">
              <Label htmlFor="organization-parent-session-summary">עדכון למחברת קשר / להורים</Label>
              <textarea
                id="organization-parent-session-summary"
                value={parentSummary}
                onChange={(event) => setParentSummary(event.target.value)}
                className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm leading-6"
                data-testid="textarea-organization-parent-summary"
              />
              <Button type="button" variant="outline" className="w-full gap-2" onClick={() => void copyText(parentSummary, "עדכון ההורים")} data-testid="button-copy-organization-parent-summary">
                <Copy className="h-4 w-4" />
                העתק עדכון למחברת קשר / להורים
              </Button>
            </div>
          )}
          {teamSummary && (
            <div className="space-y-2 rounded-xl border border-emerald-100 bg-white p-3">
              <Label htmlFor="organization-team-session-summary">עדכון לצוות הגן</Label>
              <textarea
                id="organization-team-session-summary"
                value={teamSummary}
                onChange={(event) => setTeamSummary(event.target.value)}
                className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm leading-6"
                data-testid="textarea-organization-team-summary"
              />
              <Button type="button" variant="outline" className="w-full gap-2" onClick={() => void copyText(teamSummary, "עדכון הצוות")} data-testid="button-copy-organization-team-summary">
                <Copy className="h-4 w-4" />
                העתק עדכון לצוות הגן
              </Button>
            </div>
          )}
        </section>
      )}
    </form>
  );
}