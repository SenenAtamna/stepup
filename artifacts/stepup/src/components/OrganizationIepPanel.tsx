import React, { useMemo, useState } from "react";
import { Download, FileText, History, Loader2, Pencil, Plus, Save, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { downloadApiBlob, invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";

export type OrganizationIepGoal = {
  description: string;
  category: string;
  indicators: string;
  strategies: string;
  timeline: string;
};
export type OrganizationIepContent = {
  summary: string;
  strengths_and_successes: string;
  present_level: string;
  goals: OrganizationIepGoal[];
  recommendations: string;
  parent_recommendations: string;
  history?: string;
};
export type OrganizationIep = {
  id: string;
  childId: string;
  schoolYear: string;
  period: string;
  isActive: boolean;
  content: OrganizationIepContent;
  createdAt: string;
  createdBy?: string;
};

const emptyGoal = (): OrganizationIepGoal => ({ description: "", category: "", indicators: "", strategies: "", timeline: "" });
const emptyContent = (): OrganizationIepContent => ({
  summary: "", strengths_and_successes: "", present_level: "", goals: [emptyGoal()],
  recommendations: "", parent_recommendations: "",
});

type Props = {
  childId: string;
  organizationId?: string;
  ieps: OrganizationIep[];
  canManage: boolean;
  onSaved: () => Promise<void> | void;
};

export function OrganizationIepPanel({ childId, organizationId, ieps, canManage, onSaved }: Props) {
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = useMemo(() => ieps.find((iep) => iep.isActive) || ieps[0], [ieps]);
  const [schoolYear, setSchoolYear] = useState(active?.schoolYear || "");
  const [period, setPeriod] = useState(active?.period || "תחילת שנה");
  const [content, setContent] = useState<OrganizationIepContent>(active?.content || emptyContent());

  const beginCreate = () => {
    setSchoolYear("");
    setPeriod("תחילת שנה");
    setContent(emptyContent());
    setError(null);
    setEditing(true);
  };
  const beginEdit = () => {
    if (!active) return beginCreate();
    setSchoolYear(active.schoolYear);
    setPeriod(active.period);
    setContent({ ...emptyContent(), ...active.content, goals: active.content?.goals?.length ? active.content.goals : [emptyGoal()] });
    setError(null);
    setEditing(true);
  };
  const updateContent = (field: keyof OrganizationIepContent, value: string) => setContent((current) => ({ ...current, [field]: value }));
  const updateGoal = (index: number, field: keyof OrganizationIepGoal, value: string) => setContent((current) => ({ ...current, goals: current.goals.map((goal, goalIndex) => goalIndex === index ? { ...goal, [field]: value } : goal) }));

  const save = async () => {
    if (!schoolYear.trim() || saving || !canManage) return;
    setSaving(true);
    setError(null);
    const payload = { schoolYear: schoolYear.trim(), period, content: { ...content, goals: content.goals.filter((goal) => goal.description.trim()).map((goal) => ({ ...goal, description: goal.description.trim() })) } };
    const result = active && active.isActive
      ? await invokeApi(`school-clinic/children/${childId}/ieps/${active.id}`, { content: payload.content }, { method: "PATCH", organizationId })
      : await invokeApi(`school-clinic/children/${childId}/ieps`, payload, { organizationId });
    if (result.error || result.data?.error) {
      const message = result.data?.error || result.error?.message || "לא ניתן לשמור את התל״א הארגונית";
      setError(message);
      showError(message);
      setSaving(false);
      return;
    }
    setEditing(false);
    setSaving(false);
    await onSaved();
    showSuccess("התל״א הארגונית נשמרה");
  };

  const download = async (iep: OrganizationIep) => {
    setDownloading(iep.id);
    const result = await downloadApiBlob(
      `school-clinic/children/${childId}/ieps/${iep.id}/docx`,
      { organizationId },
    );
    if (result.error || !result.blob) {
      showError(result.error?.message || "הורדת קובץ Word נכשלה");
      setDownloading(null);
      return;
    }
    const url = URL.createObjectURL(result.blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = result.fileName || `תלא-${schoolYear || iep.schoolYear}.docx`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setDownloading(null);
  };

  return (
    <Card className="border-none bg-white shadow-sm" dir="rtl" data-testid="organization-iep-panel">
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="flex items-center gap-2 text-lg"><FileText className="h-5 w-5 text-primary" />תוכנית תל״א ארגונית</CardTitle>
        <div className="flex flex-wrap gap-2">
          {canManage && <Button type="button" size="sm" onClick={active ? beginEdit : beginCreate} className="gap-2" data-testid="button-edit-organization-iep">{active ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{active ? "עריכת תוכנית" : "יצירת תוכנית"}</Button>}
          {ieps.length > 1 && <Button type="button" size="sm" variant="outline" onClick={() => setShowHistory((value) => !value)} className="gap-2" data-testid="button-toggle-organization-iep-history"><History className="h-4 w-4" />היסטוריה</Button>}
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="organization-iep-error">{error}</p>}
        {!active && !editing && <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-sm text-slate-500" data-testid="organization-iep-empty">אין עדיין תוכנית תל״א ארגונית.</div>}
        {active && !editing && (
          <div className="space-y-4" data-testid={`organization-iep-${active.id}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-primary/[0.04] p-4">
              <div><p className="font-semibold text-slate-900">{active.schoolYear} · {active.period}</p><p className="mt-1 text-xs text-slate-500">נוצרה בתאריך {active.createdAt}</p></div>
              <Button type="button" size="sm" variant="outline" onClick={() => void download(active)} disabled={downloading === active.id} className="gap-2" data-testid={`button-download-organization-iep-${active.id}`}>{downloading === active.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}הורדת Word</Button>
            </div>
            <IepReadOnly content={active.content} />
          </div>
        )}
        {editing && (
          <div className="space-y-5" data-testid="organization-iep-editor">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label htmlFor="organization-iep-school-year">שנת לימודים</Label><Input id="organization-iep-school-year" value={schoolYear} onChange={(event) => setSchoolYear(event.target.value)} placeholder="2026–2027" required data-testid="input-organization-iep-school-year" /></div>
              <div className="space-y-2"><Label htmlFor="organization-iep-period">תקופה</Label><select id="organization-iep-period" value={period} onChange={(event) => setPeriod(event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" data-testid="select-organization-iep-period"><option>תחילת שנה</option><option>אמצע שנה</option><option>סוף שנה</option></select></div>
            </div>
            {(["summary", "strengths_and_successes", "present_level", "recommendations", "parent_recommendations"] as const).map((field) => {
              const labels = { summary: "סיכום התוכנית", strengths_and_successes: "חוזקות והצלחות", present_level: "רמה נוכחית", recommendations: "המלצות לצוות", parent_recommendations: "המלצות להורים" };
              return <div className="space-y-2" key={field}><Label htmlFor={`organization-iep-${field}`}>{labels[field]}</Label><Textarea id={`organization-iep-${field}`} value={content[field]} onChange={(event) => updateContent(field, event.target.value)} className="min-h-24" data-testid={`textarea-organization-iep-${field}`} /></div>;
            })}
            <div className="space-y-3"><div className="flex items-center justify-between"><h3 className="font-semibold text-slate-800">מטרות</h3><Button type="button" size="sm" variant="outline" onClick={() => setContent((current) => ({ ...current, goals: [...current.goals, emptyGoal()] }))} className="gap-2" data-testid="button-add-organization-iep-goal"><Plus className="h-4 w-4" />הוספת מטרה</Button></div>
              {content.goals.map((goal, index) => <div key={index} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4" data-testid={`organization-iep-goal-${index}`}><div className="flex items-center justify-between"><p className="text-sm font-semibold">מטרה {index + 1}</p>{content.goals.length > 1 && <Button type="button" variant="ghost" size="icon" onClick={() => setContent((current) => ({ ...current, goals: current.goals.filter((_, goalIndex) => goalIndex !== index) }))} aria-label={`מחיקת מטרה ${index + 1}`}><X className="h-4 w-4" /></Button>}</div><Textarea value={goal.description} onChange={(event) => updateGoal(index, "description", event.target.value)} placeholder="תיאור מטרה תפקודית ומדידה" required className="min-h-20" data-testid={`textarea-organization-iep-goal-description-${index}`} /><div className="grid gap-3 sm:grid-cols-2">{(["category", "indicators", "strategies", "timeline"] as const).map((field) => <Input key={field} value={goal[field]} onChange={(event) => updateGoal(index, field, event.target.value)} placeholder={{ category: "תחום", indicators: "אמות מידה להערכה", strategies: "דרכי פעולה", timeline: "לוח זמנים" }[field]} data-testid={`input-organization-iep-goal-${field}-${index}`} />)}</div></div>)}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button type="button" variant="outline" onClick={() => setEditing(false)} disabled={saving}>ביטול</Button><Button type="button" onClick={() => void save()} disabled={saving || !schoolYear.trim()} className="gap-2" data-testid="button-save-organization-iep">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}שמירת תוכנית</Button></div>
          </div>
        )}
        {showHistory && <div className="space-y-2 border-t border-slate-100 pt-4" data-testid="organization-iep-history"><h3 className="font-semibold text-slate-800">תוכניות קודמות</h3>{ieps.filter((iep) => iep.id !== active?.id).map((iep) => <div key={iep.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-100 p-3 text-sm"><span>{iep.schoolYear} · {iep.period}</span><Button type="button" variant="ghost" size="sm" onClick={() => void download(iep)} disabled={downloading === iep.id} data-testid={`button-download-organization-iep-${iep.id}`}>{downloading === iep.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} הורדה</Button></div>)}</div>}
      </CardContent>
    </Card>
  );
}

function IepReadOnly({ content }: { content?: OrganizationIepContent }) {
  const safe = content || emptyContent();
  const blocks = [
    ["סיכום", safe.summary],
    ["חוזקות והצלחות", safe.strengths_and_successes],
    ["רמה נוכחית", safe.present_level],
    ["המלצות לצוות", safe.recommendations],
    ["המלצות להורים", safe.parent_recommendations],
  ] as const;
  return <div className="space-y-4">{blocks.filter(([, value]) => value).map(([label, value]) => <div key={label}><h3 className="text-sm font-semibold text-slate-800">{label}</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{value}</p></div>)}{safe.goals?.length ? <div><h3 className="text-sm font-semibold text-slate-800">מטרות</h3><div className="mt-2 space-y-2">{safe.goals.map((goal, index) => <div key={index} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm"><p className="font-medium text-slate-800">{goal.description}</p><p className="mt-1 text-xs text-slate-500">{[goal.category, goal.indicators, goal.strategies, goal.timeline].filter(Boolean).join(" · ")}</p></div>)}</div></div> : null}</div>;
}