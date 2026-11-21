import React, { useEffect, useMemo, useState } from "react";
import { ClipboardPen, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";
import { AgreedGoalPicker } from "@/components/AgreedGoalPicker";
import { StudentDataPrivacyNotice } from "@/components/StudentDataPrivacyNotice";
import type { AgreedGoal } from "@/lib/agreed-goals";
import { formatWorkedGoalIds, parseWorkedGoalIds, stripWorkedGoalMarker } from "@/lib/goal-progress";

export type OrganizationObservation = {
  id: string;
  childId: string;
  authorId: string;
  authorName?: string;
  location: string;
  date: string;
  time: string;
  description: string;
  createdAt: string;
};

export type ObservationDraft = Omit<OrganizationObservation, "id" | "childId" | "authorId" | "authorName" | "createdAt"> & {
  workedGoalIds: string[];
};

const blank = (): ObservationDraft => ({ location: "", date: "", time: "", description: "", workedGoalIds: [] });

type Props = {
  childId: string;
  organizationId?: string;
  currentUserId?: string;
  observations: OrganizationObservation[];
  agreedGoals?: readonly AgreedGoal[];
  canAdd: boolean;
  onSaved: () => Promise<void> | void;
};

export function OrganizationObservationDialog({
  childId,
  organizationId,
  currentUserId,
  observations,
  agreedGoals = [],
  canAdd,
  onSaved,
}: Props) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<ObservationDraft[]>([blank()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ownObservations = useMemo(
    () => observations.filter((observation) => observation.authorId === currentUserId),
    [observations, currentUserId],
  );

  useEffect(() => {
    if (!open) return;
    setEntries(
      ownObservations.length
        ? ownObservations.map(({ location, date, time, description }) => ({
            location,
            date,
            time,
            description: stripWorkedGoalMarker(description),
            workedGoalIds: parseWorkedGoalIds(description),
          }))
        : [blank()],
    );
    setError(null);
  }, [open, ownObservations]);

  const update = (index: number, field: "location" | "date" | "time" | "description", value: string) => {
    setEntries((current) => current.map((entry, entryIndex) => (
      entryIndex === index ? { ...entry, [field]: value } : entry
    )));
  };

  const toggleWorkedGoal = (index: number, goalId: string) => {
    setEntries((current) => current.map((entry, entryIndex) => {
      if (entryIndex !== index) return entry;
      return {
        ...entry,
        workedGoalIds: entry.workedGoalIds.includes(goalId)
          ? entry.workedGoalIds.filter((id) => id !== goalId)
          : [...entry.workedGoalIds, goalId],
      };
    }));
  };

  const save = async () => {
    const filled = entries
      .map((entry) => ({
        location: entry.location.trim(),
        date: entry.date.trim(),
        time: entry.time.trim(),
        description: [
          entry.description.trim(),
          formatWorkedGoalIds(entry.workedGoalIds),
        ].filter(Boolean).join("\n"),
        workedGoalIds: entry.workedGoalIds,
      }))
      .filter((entry) => entry.location || entry.date || entry.time || entry.description);
    if (filled.some((entry) => !entry.description)) {
      setError("יש להשלים תיאור לכל תצפית שמולאה.");
      return;
    }
    setSaving(true);
    setError(null);
    const result = await invokeApi(
      `school-clinic/children/${childId}/observations`,
      { observations: filled.map(({ workedGoalIds: _workedGoalIds, ...entry }) => entry) },
      { organizationId },
    );
    if (result.error || result.data?.error) {
      const message = result.data?.error || result.error?.message || "לא ניתן לשמור את התצפיות";
      setError(message);
      showError(message);
      setSaving(false);
      return;
    }
    setSaving(false);
    setOpen(false);
    await onSaved();
    showSuccess("התצפיות הארגוניות נשמרו");
  };

  return (
    <Card className="border-amber-100 bg-amber-50/40 shadow-sm" dir="rtl" data-testid="organization-observations">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-lg">
          <ClipboardPen className="h-5 w-5 text-amber-700" />
          תצפיות
        </CardTitle>
        <Button type="button" size="sm" onClick={() => setOpen((value) => !value)} disabled={!canAdd} data-testid="button-open-organization-observations">
          {open ? "סגירה" : ownObservations.length ? "עריכת התצפיות שלי" : "הוספת תצפית"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <StudentDataPrivacyNotice />
        {!canAdd && (
          <p className="rounded-lg border border-amber-200 bg-white/70 p-3 text-sm text-amber-900" data-testid="organization-observations-read-only">
            תיעוד תצפיות זמין רק למשתמשים שהוקצו לתיק או למנהל/ת עם הרשאה מתאימה.
          </p>
        )}
        {!observations.length && !open ? (
          <p className="text-sm text-slate-500">עדיין לא נוספו תצפיות לתיק הארגוני.</p>
        ) : (
          <div className="space-y-3">
            {observations.map((observation) => (
              <div key={observation.id} className="rounded-xl border border-amber-100 bg-white p-3" data-testid={`organization-observation-${observation.id}`}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span className="font-semibold text-slate-700">{observation.location || "מיקום לא צוין"}</span>
                  <span>{observation.date}{observation.time ? ` · ${observation.time}` : ""}</span>
                  <span>נכתב/ה על ידי: {observation.authorName || "חבר/ת צוות"}</span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{stripWorkedGoalMarker(observation.description)}</p>
                {parseWorkedGoalIds(observation.description).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {parseWorkedGoalIds(observation.description).map((goalId) => {
                      const goal = agreedGoals.find((item) => item.id === goalId);
                      return goal ? (
                        <span key={goalId} className="rounded-full bg-blue-50 px-2 py-1 text-[11px] text-blue-800">
                          {goal.description}
                        </span>
                      ) : null;
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {open && canAdd && (
          <div className="space-y-4 border-t border-amber-100 pt-4">
            {entries.map((entry, index) => (
              <div key={index} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" data-testid={`organization-observation-entry-${index}`}>
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-slate-800">תצפית {index + 1}</p>
                  {entries.length > 1 && (
                    <Button type="button" variant="ghost" size="icon" onClick={() => setEntries((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`מחיקת תצפית ${index + 1}`} data-testid={`button-remove-organization-observation-${index}`}>
                      <Trash2 className="h-4 w-4 text-slate-500" />
                    </Button>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1"><Label htmlFor={`organization-observation-location-${index}`}>מיקום</Label><Input id={`organization-observation-location-${index}`} value={entry.location} onChange={(event) => update(index, "location", event.target.value)} data-testid={`input-organization-observation-location-${index}`} /></div>
                  <div className="space-y-1"><Label htmlFor={`organization-observation-date-${index}`}>תאריך</Label><Input id={`organization-observation-date-${index}`} type="date" value={entry.date} onChange={(event) => update(index, "date", event.target.value)} data-testid={`input-organization-observation-date-${index}`} /></div>
                  <div className="space-y-1"><Label htmlFor={`organization-observation-time-${index}`}>שעה</Label><Input id={`organization-observation-time-${index}`} type="time" value={entry.time} onChange={(event) => update(index, "time", event.target.value)} data-testid={`input-organization-observation-time-${index}`} /></div>
                </div>
                <div className="space-y-1"><Label htmlFor={`organization-observation-description-${index}`}>תיאור</Label><Textarea id={`organization-observation-description-${index}`} value={entry.description} onChange={(event) => update(index, "description", event.target.value)} className="min-h-24" required data-testid={`textarea-organization-observation-description-${index}`} /></div>
                <AgreedGoalPicker
                  goals={agreedGoals}
                  selectedIds={entry.workedGoalIds}
                  onToggle={(goalId) => toggleWorkedGoal(index, goalId)}
                  disabled={saving}
                  label="מטרות מוסכמות שנצפו או תורגלו"
                />
              </div>
            ))}
            <Button type="button" variant="outline" onClick={() => setEntries((current) => [...current, blank()])} className="gap-2" data-testid="button-add-organization-observation"><Plus className="h-4 w-4" />הוספת תצפית</Button>
            {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="organization-observations-error">{error}</p>}
            <Button type="button" onClick={() => void save()} disabled={saving} className="w-full" data-testid="button-save-organization-observations">
              {saving ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Save className="ml-2 h-4 w-4" />}שמירת תצפיות
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}