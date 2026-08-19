"use client";

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Pencil, ClipboardList, Smile, Target, Zap, TrendingUp, FileSpreadsheet, Calendar, Clock, Tag, Save, Loader2, Sparkles, Undo2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { invokeSmartContent } from '@/lib/smartContent';
import { showSuccess, showError } from '@/utils/toast';

interface SessionDialogProps {
  childId: string;
  childName: string;
  session?: any;
  onSuccess: () => void;
  trigger?: React.ReactNode;
}

const metrics = [
  { id: 'cooperation', label: 'שיתוף פעולה', icon: Smile, options: [{ label: 'מצוין', value: 'מצוין' }, { label: 'טוב', value: 'טוב' }, { label: 'חלקי', value: 'חלקי' }, { label: 'נמוך', value: 'נמוך' }] },
  { id: 'focus', label: 'מיקוד וריכוז', icon: Target, options: [{ label: 'גבוה', value: 'גבוה' }, { label: 'בינוני', value: 'בינוני' }, { label: 'נמוך', value: 'נמוך' }, { label: 'מוסח', value: 'מוסח' }] },
  { id: 'energy', label: 'רמת אנרגיה', icon: Zap, options: [{ label: 'חיונית', value: 'חיונית' }, { label: 'רגועה', value: 'רגועה' }, { label: 'חסרת שקט', value: 'חסרת שקט' }, { label: 'עייפות', value: 'עייפות' }] },
  { id: 'progress', label: 'התקדמות במפגש', icon: TrendingUp, options: [{ label: 'משמעותית', value: 'משמעותית' }, { label: 'מתונה', value: 'מתונה' }, { label: 'מינימלית', value: 'מינימלית' }, { label: 'ללא שינוי', value: 'ללא שינוי' }] }
];

const quickTags = [
  "מוטיבציה גבוהה", "עבודה עצמאית", "שיתוף פעולה מצוין", "סקרנות ויוזמה",
  "שיפור באחיזה", "ויסות עצמי טוב", "התמדה במשימה", "שימוש בתיווך חזותי",
  "תקשורת זורמת", "זקוק להפסקות"
];

const availableWorksheets = [
  "מבוכים לשיפור דיוק",
  "מצא את ההבדלים - קוגניציה",
  "זיהוי תחושות גוף - ויסות",
  "צביעה לפי מספרים",
  "תרגילי כתיבה ראשוניים",
  "משחק זיכרון חזותי"
];

const SessionDialog = ({ childId, childName, session, onSuccess, trigger }: SessionDialogProps) => {
  const isEdit = !!session;
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [worksheet, setWorksheet] = useState('');
  const [notes, setNotes] = useState('');
  const [success, setSuccess] = useState('');
  const [initiative, setInitiative] = useState('');
  const [helpfulSupport, setHelpfulSupport] = useState('');
  const [nextStep, setNextStep] = useState('');
  const [sessionDate, setSessionDate] = useState('');
  const [sessionTime, setSessionTime] = useState('');

  // Structured metrics
  const [engagement, setEngagement] = useState<number>(3);
  const [childGoals, setChildGoals] = useState<any[]>([]);
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);

  // AI note polishing: keep the therapist's original wording so they can revert.
  const [aiLoading, setAiLoading] = useState(false);
  const [originalNotes, setOriginalNotes] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      // Reset AI-polishing state on every (re)open — otherwise a retained
      // originalNotes from a previous child/session could be regenerated and
      // saved into the wrong record.
      setOriginalNotes(null);
      setAiLoading(false);
      setSuccess('');
      setInitiative('');
      setHelpfulSupport('');
      setNextStep('');
      const dateObj = session ? new Date(session.date) : new Date();
      setSessionDate(dateObj.toISOString().split('T')[0]);
      setSessionTime(dateObj.toTimeString().slice(0, 5));
      setWorksheet(session?.worksheet_name || '');

      const obs = session?.observations || "";

      const successMatch = obs.match(/\*\*(?:הצלחה מרכזית במפגש|מה הצליח היום):\*\*\s*([^\n]+)/);
      if (successMatch) setSuccess(successMatch[1].trim());

      const initiativeMatch = obs.match(/\*\*(?:יוזמה או עצמאות שנצפתה|יוזמה ועצמאות):\*\*\s*([^\n]+)/);
      if (initiativeMatch) setInitiative(initiativeMatch[1].trim());

      const supportMatch = obs.match(/\*\*(?:מה עזר להצלחה|תמיכה שעזרה):\*\*\s*([^\n]+)/);
      if (supportMatch) setHelpfulSupport(supportMatch[1].trim());

      const nextStepMatch = obs.match(/\*\*הצעד הקטן הבא:\*\*\s*([^\n]+)/);
      if (nextStepMatch) setNextStep(nextStepMatch[1].trim());

      // Engagement + worked-on goals are encoded inside the observations text
      // (the live sessions table has no dedicated columns for them).
      const engMatch = obs.match(/\*\*רמת מעורבות:\*\*\s*(\d)/);
      setEngagement(engMatch ? parseInt(engMatch[1], 10) : (session?.engagement_level ?? 3));
      const goalsMatch = obs.match(/\*\*מטרות שנעבדו:\*\*\s*([^\n]+)/);
      setSelectedGoals(
        goalsMatch
          ? goalsMatch[1].split(';').map((s: string) => s.trim()).filter(Boolean)
          : (session?.goal_areas ?? []),
      );
      const newSelections: Record<string, string> = {};
      metrics.forEach(m => {
        const match = obs.match(new RegExp(`\\*\\*${m.label}:\\*\\*\\s*([^\\n]+)`));
        if (match) newSelections[m.id] = match[1].trim();
      });
      setSelections(newSelections);

      const notesMatch = obs.split('**מהלך המפגש והערות נוספות:**');
      if (notesMatch.length > 1) {
        setNotes(notesMatch[1].trim());
      } else {
        const lastMetric = metrics[metrics.length - 1].label;
        const parts = obs.split(`**${lastMetric}:**`);
        if (parts.length > 1) {
          setNotes(
            parts[1]
              .split('\n')
              .slice(1)
              .filter((l: string) =>
                !l.startsWith('**רמת מעורבות:**') &&
                !l.startsWith('**מטרות שנעבדו:**') &&
                !l.startsWith('**הצלחה מרכזית במפגש:**') &&
                !l.startsWith('**מה הצליח היום:**') &&
                !l.startsWith('**יוזמה או עצמאות שנצפתה:**') &&
                !l.startsWith('**יוזמה ועצמאות:**') &&
                !l.startsWith('**מה עזר להצלחה:**') &&
                !l.startsWith('**תמיכה שעזרה:**') &&
                !l.startsWith('**הצעד הקטן הבא:**'),
              )
              .join('\n')
              .trim(),
          );
        } else {
          setNotes('');
        }
      }

      // Fetch Child Goals from children.yearly_goals (canonical source)
      const fetchGoals = async () => {
        try {
          const { data: childData } = await supabase
            .from('children')
            .select('yearly_goals')
            .eq('id', childId)
            .single();
          if (childData?.yearly_goals) {
            setChildGoals(childData.yearly_goals);
          }
        } catch (e) {
          console.error("[SessionDialog] Error loading child goals:", e);
        }
      };
      fetchGoals();
    }
  }, [open, session, childId]);

  const handleSelect = (id: string, value: string) => {
    setSelections(prev => ({ ...prev, [id]: value }));
  };

  const addTag = (tag: string) => {
    setNotes(prev => prev ? `${prev}, ${tag}` : tag);
  };

  const hasAnyInput =
    notes.trim().length > 0 ||
    Object.values(selections).some(Boolean) ||
    selectedGoals.length > 0 ||
    success.trim().length > 0 ||
    initiative.trim().length > 0 ||
    helpfulSupport.trim().length > 0 ||
    nextStep.trim().length > 0;

  const handleComposeReport = async () => {
    if (!hasAnyInput) {
      showError("מלא לפחות שדה אחד לפני ניסוח הדיווח");
      return;
    }
    setAiLoading(true);
    try {
      const metricValues: Record<string, string> = {};
      metrics.forEach(m => {
        if (selections[m.id]) metricValues[m.label] = selections[m.id];
      });
      const goalDescriptions = childGoals
        .filter(g => selectedGoals.includes(g.id))
        .map(g => g.description)
        .filter(Boolean);

      // Regenerate always works from the therapist's ORIGINAL note, not from
      // a previous AI output — otherwise each round drifts further.
      const sourceNotes = originalNotes !== null ? originalNotes : notes;

      const { data, error } = await invokeSmartContent({
        type: "session_note_improvement",
        childId,
        sessionDraft: {
          metrics: metricValues,
          engagement,
          goals: goalDescriptions,
          worksheet: worksheet || undefined,
          success: success.trim() || undefined,
          initiative: initiative.trim() || undefined,
          helpfulSupport: helpfulSupport.trim() || undefined,
          nextStep: nextStep.trim() || undefined,
          notes: sourceNotes,
        },
      });

      if (error || !data?.data?.note) {
        showError(error?.message || "ניסוח הדיווח נכשל, אנא נסה שוב");
      } else {
        if (originalNotes === null) setOriginalNotes(notes);
        setNotes(data.data.note);
        showSuccess("הדיווח נוסח מחדש — ניתן לערוך אותו לפני השמירה");
      }
    } catch (e: any) {
      showError(e?.message || "ניסוח הדיווח נכשל");
    } finally {
      setAiLoading(false);
    }
  };

  const handleRevertNotes = () => {
    if (originalNotes !== null) {
      setNotes(originalNotes);
      setOriginalNotes(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate date and time before proceeding
    if (!sessionDate || !sessionTime) {
      showError("אנא הזן תאריך ושעה תקינים");
      return;
    }
    const parsedDateTime = new Date(`${sessionDate}T${sessionTime}`);
    if (isNaN(parsedDateTime.getTime())) {
      showError("התאריך או השעה שהוזנו אינם תקינים");
      return;
    }

    setLoading(true);

    let formattedObservations = metrics
      .map(m => `**${m.label}:** ${selections[m.id] || 'לא צוין'}`)
      .join('\n');

    // Encode engagement + worked-on goals into the observations text —
    // the live sessions table has no dedicated columns for them.
    formattedObservations += `\n**רמת מעורבות:** ${engagement}/5`;
    if (selectedGoals.length > 0) {
      formattedObservations += `\n**מטרות שנעבדו:** ${selectedGoals.join('; ')}`;
    }

    if (success.trim()) formattedObservations += `\n**הצלחה מרכזית במפגש:** ${success.trim()}`;
    if (initiative.trim()) formattedObservations += `\n**יוזמה או עצמאות שנצפתה:** ${initiative.trim()}`;
    if (helpfulSupport.trim()) formattedObservations += `\n**מה עזר להצלחה:** ${helpfulSupport.trim()}`;
    if (nextStep.trim()) formattedObservations += `\n**הצעד הקטן הבא:** ${nextStep.trim()}`;

    if (notes.trim()) {
      formattedObservations += `\n\n**מהלך המפגש והערות נוספות:**\n${notes}`;
    }

    const combinedDateTime = parsedDateTime.toISOString();

    if (isEdit) {
      const { error } = await supabase
        .from('sessions')
        .update({ 
          observations: formattedObservations, 
          worksheet_name: worksheet, 
          date: combinedDateTime
        })
        .eq('id', session.id);
      if (error) showError("שגיאה בעדכון המפגש");
      else { showSuccess("המפגש עודכן בהצלחה"); setOpen(false); onSuccess(); }
    } else {
      const { data: insertedSession, error } = await supabase
        .from('sessions')
        .insert([{ 
          child_id: childId, 
          observations: formattedObservations, 
          worksheet_name: worksheet, 
          date: combinedDateTime
        }])
        .select()
        .single();
      if (error) showError("שגיאה בשמירת המפגש");
      else {
        showSuccess("המפגש תועד בהצלחה");
        setOpen(false);
        setSelections({});
        setWorksheet('');
        setNotes('');
        setOriginalNotes(null);
        onSuccess();

        // Background progress check trigger (only if ≥3 sessions — enough data for analysis)
        if (insertedSession?.id) {
          try {
            supabase
              .from('sessions')
              .select('*', { count: 'exact', head: true })
              .eq('child_id', childId)
              .then(({ count }) => {
                if ((count || 0) >= 3) {
                  invokeSmartContent({
                    type: "progress_check",
                    childId,
                  }).catch((e) => console.log("Background AI call:", e));
                }
              });
          } catch {
            // Silently fail - AI is best-effort
          }
        }
      }
    }
    setLoading(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          isEdit
            ? <Button variant="ghost" size="icon" className="h-6 w-6 text-slate-300 hover:text-primary opacity-0 group-hover:opacity-100 transition-opacity"><Pencil className="w-3 h-3" /></Button>
            : <Button className="gap-2 text-xs md:text-sm"><Plus className="w-4 h-4" />מפגש חדש</Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[550px] max-h-[90vh] overflow-y-auto p-0 w-[95vw]" dir="rtl">
        <div className="p-4 md:p-6 space-y-4 md:space-y-6">
          <DialogHeader>
            <DialogTitle className="text-xl md:text-2xl font-bold text-right flex items-center gap-2">
              <ClipboardList className="text-primary" />
              {isEdit ? `עריכת תיעוד: ${childName}` : `תיעוד מפגש: ${childName}`}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4 md:space-y-6">
            <div className="grid grid-cols-2 gap-3 md:gap-4 bg-slate-50 p-3 md:p-4 rounded-2xl border border-slate-100">
              <div className="space-y-2">
                <Label className="flex items-center gap-2 text-slate-700 font-bold text-[10px] md:text-xs"><Calendar className="w-3 h-3 text-primary" />תאריך המפגש</Label>
                <Input type="date" value={sessionDate} onChange={(e) => setSessionDate(e.target.value)} className="h-10 bg-white border-slate-200 rounded-xl text-xs md:text-sm" />
              </div>
              <div className="space-y-2">
                <Label className="flex items-center gap-2 text-slate-700 font-bold text-[10px] md:text-xs"><Clock className="w-3 h-3 text-primary" />שעת המפגש</Label>
                <Input type="time" value={sessionTime} onChange={(e) => setSessionTime(e.target.value)} className="h-10 bg-white border-slate-200 rounded-xl text-xs md:text-sm" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
              {metrics.map((m) => (
                <div key={m.id} className="space-y-2">
                  <Label className="flex items-center gap-2 text-slate-700 font-bold text-xs md:text-sm"><m.icon className="w-3 h-3 md:w-4 md:h-4 text-primary" />{m.label}</Label>
                  <Select value={selections[m.id]} onValueChange={(val) => handleSelect(m.id, val)}>
                    <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר..." /></SelectTrigger>
                    <SelectContent dir="rtl">{m.options.map((opt) => <SelectItem key={opt.value} value={opt.value} className="text-right text-xs md:text-sm">{opt.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <Label className="flex items-center justify-between text-slate-700 font-bold text-xs md:text-sm">
                <span className="flex items-center gap-2">
                  <Smile className="w-3 h-3 md:w-4 md:h-4 text-primary animate-pulse" />
                  רמת מעורבות המטופל (1-5)
                </span>
                <span className="text-xs text-primary font-black">{engagement} מתוך 5</span>
              </Label>
              <div className="flex items-center gap-4 bg-slate-50 p-3 rounded-xl border border-slate-100">
                <input
                  type="range"
                  min="1"
                  max="5"
                  value={engagement}
                  onChange={(e) => setEngagement(Number(e.target.value))}
                  className="flex-1 accent-primary h-2 bg-slate-200 rounded-lg cursor-pointer"
                />
              </div>
            </div>

            {childGoals.length > 0 && (
              <div className="space-y-2">
                <Label className="flex items-center gap-2 text-slate-700 font-bold text-xs md:text-sm">
                  <Target className="w-3 h-3 md:w-4 md:h-4 text-primary" />
                  מטרות שנשענו במפגש
                </Label>
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-2 max-h-[150px] overflow-y-auto">
                  {childGoals.map((goal) => {
                    const isChecked = selectedGoals.includes(goal.id);
                    return (
                      <label key={goal.id} className="flex items-center gap-3 cursor-pointer p-1.5 rounded hover:bg-slate-100 transition-colors">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {
                            if (isChecked) {
                              setSelectedGoals(selectedGoals.filter(id => id !== goal.id));
                            } else {
                              setSelectedGoals([...selectedGoals, goal.id]);
                            }
                          }}
                          className="rounded text-primary focus:ring-primary h-4 w-4 accent-primary"
                        />
                        <span className="text-xs text-slate-600 font-medium leading-tight">
                          {goal.description}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label className="flex items-center gap-2 text-slate-700 font-bold text-xs md:text-sm"><FileSpreadsheet className="w-3 h-3 md:w-4 md:h-4 text-primary" />דף עבודה למפגש</Label>
              <Select value={worksheet} onValueChange={setWorksheet}>
                <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר דף עבודה..." /></SelectTrigger>
                <SelectContent dir="rtl">{availableWorksheets.map((ws) => <SelectItem key={ws} value={ws} className="text-right text-xs md:text-sm">{ws}</SelectItem>)}</SelectContent>
              </Select>
            </div>

            <div className="space-y-3 border-t border-slate-100 pt-4 mt-2">
              <Label className="flex items-center gap-2 text-slate-700 font-bold text-xs md:text-sm">
                <Sparkles className="w-3 h-3 md:w-4 md:h-4 text-amber-500" />
                נקודות אור וצעדים להמשך
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4 bg-slate-50 p-3 md:p-4 rounded-xl border border-slate-100">
                <div className="space-y-1.5">
                  <Label className="text-[10px] md:text-xs font-semibold text-slate-600">מה הצליח היום?</Label>
                  <Input value={success} onChange={(e) => setSuccess(e.target.value)} placeholder="פעילות או רגע של הצלחה..." className="h-9 text-xs md:text-sm bg-white" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[10px] md:text-xs font-semibold text-slate-600">יוזמה ועצמאות</Label>
                  <Input value={initiative} onChange={(e) => setInitiative(e.target.value)} placeholder="משהו שהילד יזם..." className="h-9 text-xs md:text-sm bg-white" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[10px] md:text-xs font-semibold text-slate-600">איזו תמיכה עזרה?</Label>
                  <Input value={helpfulSupport} onChange={(e) => setHelpfulSupport(e.target.value)} placeholder="תיווך, התאמה, משחק..." className="h-9 text-xs md:text-sm bg-white" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[10px] md:text-xs font-semibold text-slate-600">הצעד הקטן הבא</Label>
                  <Input value={nextStep} onChange={(e) => setNextStep(e.target.value)} placeholder="מיקוד למפגש הבא..." className="h-9 text-xs md:text-sm bg-white" />
                </div>
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between">
                <Label htmlFor="notes" className="font-bold text-slate-700 text-sm md:text-base">מהלך המפגש והערות נוספות</Label>
                <span className="text-[9px] md:text-[10px] text-slate-400 flex items-center gap-1"><Tag className="w-3 h-3" /> תגיות מהירות</span>
              </div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {quickTags.map(tag => (
                  <button key={tag} type="button" onClick={() => addTag(tag)} className="text-[9px] md:text-[10px] bg-slate-100 hover:bg-primary/10 hover:text-primary text-slate-600 px-2 py-1 rounded-full transition-colors border border-slate-200">+ {tag}</button>
                ))}
              </div>
              <Textarea id="notes" placeholder="תאר בקצרה מה היה במפגש..." value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-[100px] md:min-h-[120px] text-right bg-slate-50 border-slate-200 rounded-2xl text-sm" />
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleComposeReport}
                  disabled={aiLoading || loading || !hasAnyInput}
                  className="gap-1.5 rounded-xl text-xs md:text-sm border-primary/30 text-primary hover:bg-primary/5"
                >
                  {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {aiLoading ? "מנסח..." : originalNotes !== null ? "נסח שוב" : "נסח דיווח מקצועי"}
                </Button>
                {originalNotes !== null && !aiLoading && (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleRevertNotes}
                      className="gap-1.5 rounded-xl text-xs text-slate-500"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      שחזר נוסח מקורי
                    </Button>
                    <span className="text-[10px] text-primary/70 bg-primary/5 border border-primary/10 rounded-full px-2 py-0.5">
                      נוסח על ידי AI — מומלץ לעבור ולערוך לפני שמירה
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex gap-3 pt-4 sticky bottom-0 bg-white pb-2">
              <Button type="submit" className="flex-1 h-11 md:h-12 text-base md:text-lg shadow-lg shadow-primary/20 rounded-2xl" disabled={loading}>
                {loading ? <Loader2 className="w-4 h-4 md:w-5 md:h-5 animate-spin ml-2" /> : <Save className="w-4 h-4 md:w-5 md:h-5 ml-2" />}
                {loading ? "שומר..." : isEdit ? "עדכן תיעוד מפגש" : "שמור תיעוד מפגש"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} className="h-11 md:h-12 rounded-2xl text-sm md:text-base">ביטול</Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default SessionDialog;
