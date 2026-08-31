import React, { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, Check, Edit3, Eye, FileText, Loader2, MessageCircle, Printer, Save, Sparkles, Wand2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSessionPreparations } from "@/hooks/use-session-preparations";
import { generateSessionPreparation, type SessionPreparation } from "@/lib/session-preparations";
import { nextScheduledSession, localDateInput } from "@/lib/therapist-work";
import type { Child } from "@/lib/models";
import { showError, showSuccess } from "@/utils/toast";

interface PreparationWorkspaceProps {
  child: Child;
  profession?: string;
}

const dateLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("he-IL", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

function listText(items: unknown) {
  return Array.isArray(items) ? items.filter((item) => typeof item === "string").join("\n") : "";
}

export default function PreparationWorkspace({ child, profession }: PreparationWorkspaceProps) {
  const navigate = useNavigate();
  const { preparations, isLoading, error, refetch, update } = useSessionPreparations(child.id);
  const next = useMemo(() => nextScheduledSession(child.schedule), [child.schedule]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [instruction, setInstruction] = useState("");
  const [manualDate, setManualDate] = useState(next?.date || localDateInput());
  const [generating, setGenerating] = useState(false);
  const [autoGenerating, setAutoGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const attemptedAuto = useRef<string | null>(null);
  const [focus, setFocus] = useState("");
  const [structure, setStructure] = useState("");
  const [activities, setActivities] = useState("");
  const [materials, setMaterials] = useState("");
  const [therapistNotes, setTherapistNotes] = useState("");
  const [worksheetTitle, setWorksheetTitle] = useState("");
  const [worksheetChildMessage, setWorksheetChildMessage] = useState("");
  const [worksheetInstructions, setWorksheetInstructions] = useState("");
  const [worksheetPrompts, setWorksheetPrompts] = useState("");

  const sorted = useMemo(
    () => [...preparations].sort((a, b) => {
      const dateOrder = b.session_date.localeCompare(a.session_date);
      if (dateOrder !== 0) return dateOrder;
      const createdOrder = Date.parse(b.created_at) - Date.parse(a.created_at);
      if (Number.isFinite(createdOrder) && createdOrder !== 0) return createdOrder;
      const updatedOrder = Date.parse(b.updated_at) - Date.parse(a.updated_at);
      if (Number.isFinite(updatedOrder) && updatedOrder !== 0) return updatedOrder;
      return b.id.localeCompare(a.id);
    }),
    [preparations],
  );
  const historyLabels = useMemo(() => {
    const sameDatePositions = new Map<string, number>();
    const sameDateTotals = new Map<string, number>();
    for (const item of sorted) {
      sameDateTotals.set(item.session_date, (sameDateTotals.get(item.session_date) || 0) + 1);
    }
    return new Map(sorted.map((item) => {
      const position = sameDatePositions.get(item.session_date) || 0;
      sameDatePositions.set(item.session_date, position + 1);
      const total = sameDateTotals.get(item.session_date) || 1;
      const revision = total > 1 ? ` · גרסה ${total - position}` : "";
      const automatic = item.generation_metadata?.automatic ? " · אוטומטית" : "";
      return [item.id, `${dateLabel(item.session_date)}${revision}${automatic}`];
    }));
  }, [sorted]);
  const current = sorted.find((item) => item.id === selectedId) ||
    (next && sorted.find((item) => item.session_date === next.date)) ||
    sorted[0] ||
    null;

  useEffect(() => {
    if (current?.id && current.id !== selectedId) setSelectedId(current.id);
  }, [current?.id, selectedId]);

  useEffect(() => {
    if (!current) return;
    setFocus(current.therapist_plan?.focus || "");
    setStructure(
      (current.therapist_plan?.session_structure || [])
        .map((item) => [item.duration, item.activity, item.purpose].filter(Boolean).join(" | "))
        .join("\n"),
    );
    setActivities((current.activities || []).map((item) => item.name).join("\n"));
    setMaterials(listText(current.materials));
    setTherapistNotes(current.therapist_plan?.therapist_notes || "");
    setWorksheetTitle(current.worksheet?.title || "");
    setWorksheetChildMessage(current.worksheet?.child_message || "");
    setWorksheetInstructions(current.worksheet?.instructions || "");
    setWorksheetPrompts(listText(current.worksheet?.prompts));
  }, [current?.id]);

  useEffect(() => {
    if (isLoading || error || !next || attemptedAuto.current === next.date) return;
    const hasPreparation = preparations.some(
      (item) => item.session_date === next.date && ["ready", "generating"].includes(item.status),
    );
    if (hasPreparation) {
      attemptedAuto.current = next.date;
      return;
    }
    attemptedAuto.current = next.date;
    setAutoGenerating(true);
    generateSessionPreparation({
      childId: child.id,
      sessionDate: next.date,
      profession,
      automatic: true,
    })
      .then(({ error: generationError }) => {
        if (generationError) showError("לא הצלחנו להכין את המפגש הבא. אפשר לנסות שוב ידנית.");
        else refetch();
      })
      .finally(() => setAutoGenerating(false));
  }, [child.id, error, isLoading, next, preparations, profession, refetch]);

  const generate = async () => {
    if (!manualDate || generating) return;
    setGenerating(true);
    try {
      const { error: generationError } = await generateSessionPreparation({
        childId: child.id,
        sessionDate: manualDate,
        therapistInstruction: instruction,
        automatic: false,
        force: true,
      });
      if (generationError) throw generationError;
      setInstruction("");
      await refetch();
      showSuccess("הצעת ההכנה נוצרה ונשמרה בהיסטוריה");
    } catch (generationError: any) {
      showError(generationError?.message || "יצירת ההכנה נכשלה. הנתונים שהקלדת נשמרו בטופס.");
    } finally {
      setGenerating(false);
    }
  };

  const save = async () => {
    if (!current || saving) return;
    setSaving(true);
    try {
      const parsedStructure = structure
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [duration, activity, purpose] = line.split("|").map((item) => item.trim());
          return { duration, activity: activity || duration, purpose: purpose || "" };
        });
      const existingActivities = current.activities || [];
      await update(current.id, {
        therapist_plan: { focus, session_structure: parsedStructure, therapist_notes: therapistNotes },
        activities: activities.split("\n").map((name) => name.trim()).filter(Boolean).map((name, index) => ({
          name,
          rationale: existingActivities.find((item) => item.name === name)?.rationale || existingActivities[index]?.rationale || "",
          evidence: existingActivities.find((item) => item.name === name)?.evidence || existingActivities[index]?.evidence || [],
          steps: existingActivities[index]?.steps || [],
          materials: existingActivities[index]?.materials || [],
          age_adaptation: existingActivities[index]?.age_adaptation || "",
          environmental_adaptations: existingActivities[index]?.environmental_adaptations || [],
          scaffolding: existingActivities[index]?.scaffolding || {},
          goal_links: existingActivities[index]?.goal_links || [],
        })),
        materials: materials.split("\n").map((item) => item.trim()).filter(Boolean),
        worksheet: {
          ...current.worksheet,
          title: worksheetTitle,
          child_message: worksheetChildMessage,
          instructions: worksheetInstructions,
          prompts: worksheetPrompts.split("\n").map((item) => item.trim()).filter(Boolean),
        },
      });
      showSuccess("ההכנה נשמרה");
    } catch (saveError: any) {
      showError(saveError?.message || "לא ניתן לשמור את ההכנה כרגע");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="min-w-0 border-none shadow-sm" dir="rtl">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Sparkles className="w-5 h-5 text-primary" />
          הכנה למפגש הבא
          {autoGenerating && <span className="text-xs font-normal text-slate-400">נוצרת ברקע...</span>}
        </CardTitle>
        <p className="text-xs text-slate-500">
          הצעה מקצועית לעריכה. היא אינה מחליפה שיקול דעת ואינה יוצרת תיעוד של מפגש.
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="rounded-2xl border border-primary/15 bg-primary/5 p-4 space-y-3">
          <div className="min-w-0 flex items-start gap-2 break-words text-sm font-bold text-primary">
            <Wand2 className="w-4 h-4" />
            {next ? `המפגש הבא: ${dateLabel(next.date)}${next.time ? ` בשעה ${next.time}` : ""}` : "אין מפגש מתוזמן"}
          </div>
          <p className="text-[11px] text-slate-500">
            {next ? "הכנה תיווצר אוטומטית פעם אחת לכל תאריך. אפשר לבקש מיקוד אחר וליצור גרסה חדשה." : "אפשר ליצור הכנה גם לילד ללא לוח שבועי, בלי ליצור מפגש ביומן."}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-[180px_1fr_auto] gap-2">
            <Input type="date" value={manualDate} onChange={(event) => setManualDate(event.target.value)} className="bg-white" />
            <Input
              value={instruction}
              onChange={(event) => setInstruction(event.target.value)}
              placeholder="מה השתנה או במה תרצו להתמקד במפגש?"
              className="bg-white"
            />
            <Button onClick={generate} disabled={generating || !manualDate} className="w-full gap-2 md:w-auto">
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              {generating ? "יוצר..." : "צור / רענן הכנה"}
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-400"><Loader2 className="w-4 h-4 animate-spin" /> טוען הכנות...</div>
        ) : error ? (
          <div className="rounded-2xl border border-dashed border-red-200 bg-red-50 p-5 text-center text-sm text-red-700">
            לא ניתן לטעון את היסטוריית ההכנות.
            <Button variant="outline" size="sm" className="mr-2" onClick={() => refetch()}>נסה שוב</Button>
          </div>
        ) : !current ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
            עדיין אין הכנה למפגש. אפשר ליצור אחת מהטופס למעלה.
          </div>
        ) : (
          <>
            <div className="flex flex-col items-stretch justify-between gap-2 sm:flex-row sm:items-center">
              <div className="min-w-0 flex items-center gap-2 break-words text-sm font-bold text-slate-800">
                <Calendar className="w-4 h-4 text-primary" />
                {dateLabel(current.session_date)}
                <span className="text-[10px] rounded-full bg-amber-50 text-amber-700 px-2 py-1">הצעה לעריכה</span>
              </div>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <Button variant="outline" size="sm" className="min-w-0 flex-1 gap-1 sm:flex-none" onClick={() => navigate(`/child/${child.id}/preparation/${current.id}/worksheet`)}>
                  <FileText className="w-3.5 h-3.5" /> דף עבודה לילד
                </Button>
                <Button size="sm" className="min-w-0 flex-1 gap-1 sm:flex-none" onClick={save} disabled={saving}>
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} שמור עריכה
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-3">
                <h3 className="font-bold text-sm flex items-center gap-2"><Edit3 className="w-4 h-4 text-primary" /> תכנית למטפל/ת</h3>
                <label className="block text-xs font-semibold text-slate-600">מיקוד מוצע</label>
                <Textarea value={focus} onChange={(event) => setFocus(event.target.value)} className="bg-slate-50" />
                <label className="block text-xs font-semibold text-slate-600">מבנה המפגש (שורה: שלב | פעילות | מטרה)</label>
                <Textarea value={structure} onChange={(event) => setStructure(event.target.value)} className="bg-slate-50 min-h-[110px]" />
                 <label className="block text-xs font-semibold text-slate-600">פעילויות מוצעות (פעילות בכל שורה)</label>
                <Textarea value={activities} onChange={(event) => setActivities(event.target.value)} className="bg-slate-50" />
                 {current.activities?.some((item) => item.rationale || item.steps?.length) && (
                   <div className="rounded-2xl border border-violet-100 bg-violet-50/60 p-3 space-y-2">
                     <p className="text-xs font-bold text-violet-900">למה הפעילויות הוצעו</p>
                     {current.activities.map((activity, index) => (
                       <div key={`${activity.name}-${index}`} className="rounded-xl bg-white/80 p-2.5 text-xs text-slate-700">
                         <p className="font-bold text-slate-900">{activity.name}</p>
                         {activity.rationale && <p className="mt-1 text-slate-600">{activity.rationale}</p>}
                          {activity.goal && <p className="mt-1 text-slate-500">מטרה מקצועית: {activity.goal}</p>}
                          {activity.evidence?.length ? (
                            <p className="mt-1 text-slate-500">מבוסס על: {activity.evidence.join(" · ")}</p>
                          ) : null}
                         {activity.steps?.length ? (
                           <p className="mt-1 text-slate-500">שלבים: {activity.steps.join(" · ")}</p>
                         ) : null}
                          {activity.materials?.length ? (
                            <p className="mt-1 text-slate-500">חומרים אפשריים: {activity.materials.join(" · ")}</p>
                          ) : null}
                          {activity.age_adaptation && (
                            <p className="mt-1 text-slate-500">התאמת גיל: {activity.age_adaptation}</p>
                          )}
                          {activity.environmental_adaptations?.length ? (
                            <p className="mt-1 text-slate-500">התאמות סביבה: {activity.environmental_adaptations.join(" · ")}</p>
                          ) : null}
                          {(activity.scaffolding?.if_too_hard || activity.scaffolding?.if_too_easy) && (
                            <p className="mt-1 text-slate-500">
                              הדרגתיות: {[
                                activity.scaffolding.if_too_hard && `הקלה — ${activity.scaffolding.if_too_hard}`,
                                activity.scaffolding.if_too_easy && `העמקה — ${activity.scaffolding.if_too_easy}`,
                              ].filter(Boolean).join(" · ")}
                            </p>
                          )}
                       </div>
                     ))}
                   </div>
                 )}
                <label className="block text-xs font-semibold text-slate-600">חומרים (חומר בכל שורה)</label>
                <Textarea value={materials} onChange={(event) => setMaterials(event.target.value)} className="bg-slate-50" />
                <label className="block text-xs font-semibold text-slate-600">הערות למטפל/ת בלבד</label>
                <Textarea value={therapistNotes} onChange={(event) => setTherapistNotes(event.target.value)} className="bg-amber-50 border-amber-100" />
              </div>
              <div className="space-y-3">
                <h3 className="font-bold text-sm flex items-center gap-2"><FileText className="w-4 h-4 text-primary" /> דף עבודה לילד/ה</h3>
                <p className="text-[11px] text-slate-500">התוכן כאן יוצג בדף נפרד בלי ההערות למטפל/ת.</p>
                <label className="block text-xs font-semibold text-slate-600">כותרת</label>
                <Input value={worksheetTitle} onChange={(event) => setWorksheetTitle(event.target.value)} />
                 <label className="block text-xs font-semibold text-slate-600">הודעה לילד/ה</label>
                 <Input
                   value={worksheetChildMessage}
                   onChange={(event) => setWorksheetChildMessage(event.target.value)}
                   placeholder="לדוגמה: היום נתרגל יחד צעד קטן וחשוב"
                 />
                <label className="block text-xs font-semibold text-slate-600">הנחיות</label>
                <Textarea value={worksheetInstructions} onChange={(event) => setWorksheetInstructions(event.target.value)} className="min-h-[120px]" />
                <label className="block text-xs font-semibold text-slate-600">משימות / שאלות (שורה בכל פריט)</label>
                <Textarea value={worksheetPrompts} onChange={(event) => setWorksheetPrompts(event.target.value)} className="min-h-[140px]" />
                 <div className="rounded-2xl border border-sky-100 bg-sky-50/60 p-4 space-y-2">
                   <div className="flex items-center gap-2 text-xs font-bold text-sky-900">
                     <Eye className="w-3.5 h-3.5" /> תצוגה מקדימה לילד/ה
                   </div>
                   <div className="rounded-xl bg-white p-3 shadow-sm space-y-2" dir="rtl">
                     <p className="font-bold text-primary text-sm">{worksheetTitle || "דף פעילות למפגש"}</p>
                     {worksheetChildMessage && (
                       <p className="flex items-start gap-1.5 text-xs text-slate-700">
                         <MessageCircle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-sky-500" />
                         {worksheetChildMessage}
                       </p>
                     )}
                     {worksheetInstructions && (
                       <p className="text-[11px] text-slate-600 whitespace-pre-wrap line-clamp-3">{worksheetInstructions}</p>
                     )}
                     <div className="space-y-1.5">
                       {worksheetPrompts.split("\n").map((item) => item.trim()).filter(Boolean).slice(0, 3).map((prompt, index) => (
                         <div key={`${prompt}-${index}`} className="flex items-center gap-2 rounded-lg bg-slate-50 p-2 text-[11px] text-slate-700">
                           <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-white">{index + 1}</span>
                           <span className="min-w-0 truncate">{prompt}</span>
                         </div>
                       ))}
                     </div>
                   </div>
                 </div>
                <Button variant="outline" className="w-full gap-2" onClick={() => navigate(`/child/${child.id}/preparation/${current.id}/worksheet`)}>
                  <Printer className="w-4 h-4" /> צפייה והדפסה של דף העבודה
                </Button>
              </div>
            </div>
            <div className="border-t pt-4">
              <h3 className="font-bold text-sm mb-2">מטרות מקושרות</h3>
              <div className="flex flex-wrap gap-2">
                {(current.goal_links || []).length ? current.goal_links.map((goal) => (
                  <span key={goal.id || goal.description} className="text-xs rounded-full bg-emerald-50 text-emerald-700 px-3 py-1">{goal.description}</span>
                )) : <span className="text-xs text-slate-400">לא קושרו מטרות מאושרות להכנה זו.</span>}
              </div>
            </div>
          </>
        )}

        {sorted.length > 0 && (
          <div className="border-t pt-4">
            <h3 className="font-bold text-sm mb-2">היסטוריית הכנות</h3>
            <div className="flex flex-wrap gap-2">
              {sorted.map((item: SessionPreparation) => (
                <Button
                  key={item.id}
                  variant={item.id === current?.id ? "default" : "outline"}
                  size="sm"
                  className="rounded-xl text-xs"
                  onClick={() => setSelectedId(item.id)}
                  data-testid={`preparation-history-${item.id}`}
                  aria-label={`פתיחת הכנה ${historyLabels.get(item.id) || dateLabel(item.session_date)}`}
                >
                  {historyLabels.get(item.id) || dateLabel(item.session_date)}
                </Button>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}