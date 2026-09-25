import React, { useEffect, useMemo, useState, type FormEvent } from "react";
import { Check, ClipboardList, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ProfessionSessionForm } from "@/components/ProfessionSessionForm";
import { invokeApi } from "@/lib/apiClient";
import { type GoalStatus } from "@/lib/goal-progress";
import {
  getProfessionSessionForm,
  getSessionFormFields,
  type ProfessionSessionFormDefinition,
} from "@/utils/profession-session-form-schema";
import { showError, showSuccess } from "@/utils/toast";

export const ORGANIZATION_SESSION_TYPES = [
  { value: "ריפוי בעיסוק", label: "ריפוי בעיסוק", profession: "ריפוי בעיסוק" },
  { value: "קלינאות תקשורת", label: "קלינאות תקשורת", profession: "קלינאות תקשורת" },
  { value: "פיזיותרפיה", label: "פיזיותרפיה", profession: "פיזיותרפיה" },
  { value: "טיפול רגשי", label: "טיפול רגשי", profession: "טיפול רגשי" },
  { value: "ניתוח התנהגות", label: "ניתוח התנהגות", profession: "ניתוח התנהגות" },
  { value: "חינוך מיוחד", label: "חינוך מיוחד", profession: "חינוך מיוחד" },
  { value: "פגישה עם הורה", label: "פגישה עם הורה", profession: null },
  { value: "אחר", label: "אחר", profession: null },
] as const;

type Goal = { id: string; description: string };

type Props = {
  childId: string;
  organizationId?: string;
  defaultType?: string;
  defaultProfession?: string;
  iepGoals: Goal[];
  canRecord: boolean;
  onSaved: () => Promise<void> | void;
};

type Answer = string | string[];

const today = () => new Date().toISOString().slice(0, 10);

export function OrganizationSessionForm({
  childId,
  organizationId,
  defaultType = "ריפוי בעיסוק",
  defaultProfession,
  iepGoals,
  canRecord,
  onSaved,
}: Props) {
  const preferredType = ORGANIZATION_SESSION_TYPES.find((item) => item.value === defaultProfession)?.value;
  const [type, setType] = useState(preferredType || defaultType);
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  const [goalStatuses, setGoalStatuses] = useState<Record<string, GoalStatus>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedType = useMemo(
    () => ORGANIZATION_SESSION_TYPES.find((item) => item.value === type),
    [type],
  );
  const profession = selectedType?.profession || (type === defaultType ? defaultProfession : undefined);
  const form = useMemo<ProfessionSessionFormDefinition | null>(
    () => getProfessionSessionForm(profession),
    [profession],
  );

  useEffect(() => {
    if (!form) {
      setAnswers({});
      setSelectedGoals([]);
      setGoalStatuses({});
      return;
    }
    const initialAnswers: Record<string, Answer> = {};
    for (const field of getSessionFormFields(form)) {
      if (field.id === "session_time") initialAnswers[field.id] = "";
    }
    setAnswers(initialAnswers);
    setSelectedGoals([]);
    setGoalStatuses({});
  }, [form]);

  const setAnswer = (fieldId: string, value: Answer) => {
    setAnswers((current) => ({ ...current, [fieldId]: value }));
  };

  const toggleGoal = (goalId: string) => {
    setSelectedGoals((current) => current.includes(goalId)
      ? current.filter((id) => id !== goalId)
      : [...current, goalId]);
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
    const formData = Object.keys(structuredAnswers).length || selectedGoals.length
      ? {
          profession: profession || type,
          formTitle: form?.title || "שאלון מפגש",
          fieldLabels: form
            ? Object.fromEntries(getSessionFormFields(form).map((field) => [field.id, field.label]))
            : {},
          answers: structuredAnswers,
          worked_goals: selectedGoals.map((goalId) => ({
            id: goalId,
            description: iepGoals.find((goal) => goal.id === goalId)?.description || goalId,
            status: goalStatuses[goalId] || "in_progress",
          })),
        }
      : undefined;
    const result = await invokeApi(
      `school-clinic/children/${childId}/sessions`,
      { type, date, note: note.trim(), ...(formData ? { formData } : {}) },
      { organizationId },
    );
    if (result.error || result.data?.error) {
      const message = result.data?.error || result.error?.message || "לא ניתן לשמור את המפגש";
      setError(message);
      showError(message);
      setSaving(false);
      return;
    }
    setNote("");
    setAnswers({});
    setSelectedGoals([]);
    setGoalStatuses({});
    setSaving(false);
    await onSaved();
    showSuccess("המפגש נשמר בתיק הילד/ה");
  };

  const firstProfessionField = form?.sections[0]?.fields.find((field) => field.id === "session_time");

  return (
    <form onSubmit={save} className="space-y-5" dir="rtl" data-testid="organization-session-form">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        <ClipboardList className="h-5 w-5 text-primary" />
        <div>
          <h2 className="font-semibold text-slate-900">תיעוד מפגש</h2>
          <p className="text-xs text-slate-500">התיעוד נשמר בתיק הארגוני ונפרד מהערות הצוות.</p>
        </div>
      </div>
      {!canRecord && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900" data-testid="organization-session-read-only">
          תיעוד מפגש זמין רק למטפל/ת עם שיוך פעיל או למשתמש/ת שקיבלו הרשאה מפורשת.
        </div>
      )}
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="organization-session-save-error">{error}</div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="organization-session-type">סוג מפגש</Label>
          <select id="organization-session-type" value={type} onChange={(event) => setType(event.target.value)} disabled={!canRecord} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" data-testid="select-organization-session-type">
            {ORGANIZATION_SESSION_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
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
            onGoalStatusChange={(goalId, status) => setGoalStatuses((current) => ({ ...current, [goalId]: status }))}
          />
        </>
      )}
      <div className="space-y-2">
        <Label htmlFor="organization-session-note">סיכום המפגש</Label>
        <textarea id="organization-session-note" className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm leading-6" value={note} onChange={(event) => setNote(event.target.value)} placeholder="מה תרגלתם ומה חשוב שהצוות יידע?" required disabled={!canRecord} data-testid="textarea-organization-session-note" />
      </div>
      <Button type="submit" className="w-full gap-2" disabled={!canRecord || saving || !note.trim()} data-testid="button-save-organization-session">
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
        {saving ? "שומר..." : "שמירת מפגש"}
      </Button>
    </form>
  );
}