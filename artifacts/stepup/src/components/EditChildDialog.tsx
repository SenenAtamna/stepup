"use client";

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { 
  UserCog, 
  Save, 
  Activity, 
  Plus,
  Trash2,
  LayoutList,
  Wand2,
  MessageSquare,
  Lock,
  Stethoscope
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';
import { Child, YearlyGoal, ScheduleItem } from '@/lib/models';
import GoalBankDialog from './GoalBankDialog';
import { getProfessionFormConfig, type FormQuestion } from '@/utils/profession-form-config';
import {
  NOTES_FORM_KEY_BY_STORAGE,
  STATUS_FORM_KEY_BY_STORAGE,
  getCategoryNote,
  getUnclassifiedHistoricalNotes,
  isPrimaryNotesCategory,
  isQuestionOptionSelected,
  parseStoredStatus,
  serializeStoredStatus,
  setCategoryNote,
  toggleQuestionOption,
  type QuestionnaireStatusFormKey,
} from '@/utils/questionnaire-storage';
import { displayDomainLabel } from '@/utils/goal-bank';

interface EditChildDialogProps {
  child: Child;
  onSuccess: () => void;
  trigger?: React.ReactNode;
  /** Therapist's profession — controls which form fields are shown */
  therapistProfession?: string | null;
  organizationId?: string;
}

const EditChildDialog = ({ child, onSuccess, trigger, therapistProfession, organizationId }: EditChildDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '', gender: 'זכר', age: '', diagnosis: '', background: '',
    sensory: [] as string[], sensoryNotes: '',
    motorGross: [] as string[], motorGrossNotes: '',
    motorFine: [] as string[], motorFineNotes: '',
    social: [] as string[], socialNotes: '',
    cognitive: [] as string[], cognitiveNotes: '',
    adl: [] as string[], adlNotes: '',
    strengths: '', adaptations: '', organizationId: ''
  });
  const [yearlyGoals, setYearlyGoals] = useState<YearlyGoal[]>([]);
  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);

  // Get profession-specific form configuration
  const formConfig = getProfessionFormConfig(therapistProfession);

  useEffect(() => {
    if (open) {
      setFormData({
        name: child.name, gender: child.gender || 'זכר', age: child.age.toString(), diagnosis: child.diagnosis || '', background: child.background || '',
        sensory: parseStoredStatus(child.sensoryStatus), sensoryNotes: child.sensoryNotes || '',
        motorGross: parseStoredStatus(child.motorGrossStatus), motorGrossNotes: child.motorGrossNotes || '',
        motorFine: parseStoredStatus(child.motorFineStatus), motorFineNotes: child.motorFineNotes || '',
        social: parseStoredStatus(child.socialStatus), socialNotes: child.socialNotes || '',
        cognitive: parseStoredStatus(child.cognitiveStatus), cognitiveNotes: child.cognitiveNotes || '',
        adl: parseStoredStatus(child.adlStatus), adlNotes: child.adlNotes || '',
        strengths: child.strengths || '', adaptations: child.adaptations || '',
        organizationId: child.organizationId || ''
      });
      setYearlyGoals(child.yearlyGoals || []);
      setSchedule(child.schedule || []);
    }
  }, [open, child]);

  const toggleOption = (
    field: QuestionnaireStatusFormKey,
    question: FormQuestion,
    option: string,
  ) => {
    setFormData((current) => ({
      ...current,
      [field]: toggleQuestionOption(current[field], question, option),
    }));
  };

  const addGoal = (description: string = '') => {
    setYearlyGoals([...yearlyGoals, { id: crypto.randomUUID(), description, status: 'not_started', category: 'כללי' }]);
  };

  const updateGoal = (id: string, text: string) => {
    setYearlyGoals(yearlyGoals.map(g => g.id === id ? { ...g, description: text } : g));
  };

  const removeGoal = (id: string) => {
    setYearlyGoals(yearlyGoals.filter(g => g.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const { error } = await supabase
      .from('children')
      .update({ 
        diagnosis: formData.diagnosis, background: formData.background,
        sensory_status: serializeStoredStatus(formData.sensory), sensory_notes: formData.sensoryNotes,
        motor_gross_status: serializeStoredStatus(formData.motorGross), motor_gross_notes: formData.motorGrossNotes,
        motor_fine_status: serializeStoredStatus(formData.motorFine), motor_fine_notes: formData.motorFineNotes,
        social_status: serializeStoredStatus(formData.social), social_notes: formData.socialNotes,
        cognitive_status: serializeStoredStatus(formData.cognitive), cognitive_notes: formData.cognitiveNotes,
        adl_status: serializeStoredStatus(formData.adl), adl_notes: formData.adlNotes,
        strengths: formData.strengths, adaptations: formData.adaptations,
        yearly_goals: yearlyGoals, schedule: schedule,
        organization_id: formData.organizationId || null,
      })
      .eq('id', child.id);

    if (error) {
      showError("שגיאה בעדכון הפרופיל");
    } else {
      showSuccess("הפרופיל עודכן בהצלחה!");
      setOpen(false);
      onSuccess();
    }
    setLoading(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || <Button variant="outline" size="sm" className="gap-2 rounded-xl border-primary/20 text-primary hover:bg-primary/5 text-xs md:text-sm"><UserCog className="w-4 h-4" />מילוי פרופיל ילד</Button>}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[950px] w-[95vw] max-h-[90vh] overflow-y-auto p-0" dir="rtl">
        <div className="p-3 md:p-8 space-y-6 md:space-y-8">
          <DialogHeader>
            <div className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:items-center">
              <DialogTitle className="min-w-0 flex-1 break-words pr-8 text-xl md:text-2xl font-bold text-right flex items-start gap-2"><Wand2 className="text-primary w-5 h-5 md:w-6 md:h-6 shrink-0" /><span className="min-w-0 break-words">בניית פרופיל חכם להפקת תל"א</span></DialogTitle>
              {therapistProfession && (
                <Badge variant="secondary" className="max-w-full flex items-center gap-1.5 break-words text-xs px-2.5 py-1 rounded-full bg-primary/10 text-primary border-primary/20 whitespace-normal">
                  <Stethoscope className="w-3 h-3" />
                  {therapistProfession}
                </Badge>
              )}
            </div>
            <DialogDescription className="text-slate-500 text-right text-xs md:text-sm">מילוי מדויק יאפשר למערכת לבנות תוכנית טיפול מקצועית.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-6 md:space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 md:gap-4">
               <div className="space-y-2 md:col-span-2">
                 <Label htmlFor="edit-child-name" className="flex items-center gap-1 text-xs md:text-sm">
                   שם המטופל
                   <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                 </Label>
                 <Input
                   id="edit-child-name"
                   value={formData.name}
                   readOnly
                   aria-readonly="true"
                   required
                   className="h-10 md:h-11 cursor-not-allowed rounded-xl bg-slate-100 text-sm text-slate-500"
                 />
                 <p className="text-xs text-slate-500">שם המטופל אינו ניתן לשינוי במסך זה.</p>
               </div>
               <div className="space-y-2">
                 <Label htmlFor="edit-child-gender" className="flex items-center gap-1 text-xs md:text-sm">
                   מגדר
                   <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                 </Label>
                 <Select value={formData.gender} disabled>
                   <SelectTrigger id="edit-child-gender" aria-disabled="true" className="h-10 md:h-11 cursor-not-allowed bg-slate-100 text-right flex-row-reverse text-sm text-slate-500">
                     <SelectValue />
                   </SelectTrigger>
                   <SelectContent dir="rtl">
                     <SelectItem value="זכר">זכר</SelectItem>
                     <SelectItem value="נקבה">נקבה</SelectItem>
                   </SelectContent>
                 </Select>
               </div>
               <div className="space-y-2">
                 <Label htmlFor="edit-child-age" className="flex items-center gap-1 text-xs md:text-sm">
                   גיל
                   <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                 </Label>
                 <Input
                   id="edit-child-age"
                   type="number"
                   value={formData.age}
                   readOnly
                   aria-readonly="true"
                   required
                   className="h-10 md:h-11 cursor-not-allowed rounded-xl bg-slate-100 text-sm text-slate-500"
                 />
               </div>
            </div>

           <div className="space-y-2">
             <Label className="text-xs md:text-sm">מסגרת טיפול</Label>
             <Select
               value={formData.organizationId || "private"}
               onValueChange={(value) =>
                 setFormData({
                   ...formData,
                   organizationId: value === "private" ? "" : value,
                 })
               }
             >
               <SelectTrigger className="h-10 md:h-11 rounded-xl bg-slate-50 text-right flex-row-reverse text-sm">
                 <SelectValue />
               </SelectTrigger>
               <SelectContent dir="rtl">
                 <SelectItem value="private">עבודה פרטית</SelectItem>
                 {organizationId ? (
                   <SelectItem value={organizationId}>בית הספר / הקליניקה המחוברים</SelectItem>
                 ) : null}
               </SelectContent>
             </Select>
             <p className="text-xs text-slate-500">
               שינוי השיוך משפיע על הקשר שבו המטופל מופיע בדשבורד.
             </p>
           </div>
            
            <div className="space-y-2"><Label className="text-xs md:text-sm">אבחנה פורמלית</Label><Input value={formData.diagnosis} onChange={(e) => setFormData({...formData, diagnosis: e.target.value})} className="h-10 md:h-11 rounded-xl bg-slate-50 text-sm" /></div>

            {/* ── PROFESSION-SPECIFIC FUNCTIONAL DOMAINS ── */}
            <div className="space-y-4 md:space-y-6 border-t pt-4 md:pt-6">
              <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm md:text-base">
                <Activity className="w-4 h-4 md:w-5 md:h-5 text-primary" />
                ניתוח תחומי תפקוד — {formConfig.professionLabel}
              </h3>
              <div className="space-y-6 md:space-y-8">
                {formConfig.domains.map((domain, index) => {
                  const notesKey = NOTES_FORM_KEY_BY_STORAGE[domain.notesStorageKey];
                  const primaryNotesCategory = isPrimaryNotesCategory(formConfig.domains, index);
                  const historicalNotes = primaryNotesCategory
                    ? getUnclassifiedHistoricalNotes(formData[notesKey])
                    : [];
                  return (
                    <div
                      key={domain.id}
                      className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6 bg-slate-50/50 p-3 md:p-5 rounded-2xl border border-slate-100"
                      data-testid={`questionnaire-category-${domain.id}`}
                    >
                      <div className="space-y-4">
                        <Label className="text-sm md:text-base font-bold text-primary flex items-center gap-2">{displayDomainLabel(domain.label || domain.id)}</Label>
                        <div className="space-y-3.5">
                          {domain.questions.map((question) => {
                            const stateKey = STATUS_FORM_KEY_BY_STORAGE[question.storageKey];
                            return (
                              <div key={question.id} className="space-y-2 bg-white/60 p-3 rounded-xl border border-slate-100/80 shadow-sm">
                                <Label className="text-[11px] md:text-xs font-bold text-slate-800 leading-tight block">{question.text}</Label>
                                <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5 pt-1">
                                  {question.options.map((option) => (
                                    <div key={option} className="flex min-w-0 items-start gap-2 group">
                                      <Checkbox
                                        id={`${question.id}-${option}`}
                                        checked={isQuestionOptionSelected(formData[stateKey], question, option)}
                                        onCheckedChange={() => toggleOption(stateKey, question, option)}
                                        className="mt-0.5"
                                        data-testid={`question-option-${question.id}-${question.options.indexOf(option)}`}
                                      />
                                      <label
                                        htmlFor={`${question.id}-${option}`}
                                        className="min-w-0 flex-1 break-words text-[10px] md:text-[11px] leading-tight text-slate-600 group-hover:text-primary cursor-pointer"
                                      >
                                        {option}
                                      </label>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-[10px] md:text-xs font-bold text-slate-500 flex items-center gap-1">
                          <MessageSquare className="w-3 h-3" />פירוט נוסף, הצלחות ותמיכות עוזרות
                        </Label>
                        <Textarea
                          value={getCategoryNote(
                            formData[notesKey],
                            formConfig.professionKey,
                            domain.id,
                            primaryNotesCategory,
                          )}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              [notesKey]: setCategoryNote(
                                formData[notesKey],
                                formConfig.professionKey,
                                domain.id,
                                e.target.value,
                                primaryNotesCategory,
                              ),
                            })
                          }
                          className="min-h-[100px] md:min-h-[140px] bg-white border-slate-200 rounded-xl text-xs"
                          placeholder="פרט/י כאן על הקשיים, אך גם: במה הילד/ה כבר מצליח/ה בתחום זה? איזו תמיכה או סביבה עוזרת לו/לה כיום?"
                          data-testid={`questionnaire-notes-${domain.id}`}
                        />
                        {historicalNotes.length > 0 && (
                          <div
                            className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[10px] text-amber-950"
                            data-testid={`historical-notes-${domain.notesStorageKey}`}
                          >
                            <p className="font-bold mb-1">
                              הערות היסטוריות ללא שיוך מקצועי
                            </p>
                            <p className="mb-2 text-amber-800">
                              ההערות נשמרו בפורמט ישן. הן מוצגות לשחזור, אך אינן משויכות אוטומטית לשאלון הנוכחי.
                            </p>
                            {historicalNotes.map((historical) => (
                              <p
                                key={historical.categoryId}
                                className="whitespace-pre-wrap"
                              >
                                {historical.note}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t pt-4 md:pt-6">
              <div className="space-y-2">
                <Label className="text-xs md:text-sm">חוזקות, תחומי עניין ומה שעובד היטב</Label>
                <Textarea value={formData.strengths} onChange={(e) => setFormData({ ...formData, strengths: e.target.value })} className="min-h-[70px] rounded-xl bg-slate-50 text-sm" placeholder="באילו פעילויות הילד/ה משתתף/ת בהצלחה? מה מעורר בו/בה יוזמה? מה עוזר לו/לה להצליח?" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs md:text-sm">התאמות סביבתיות</Label>
                <Textarea value={formData.adaptations} onChange={(e) => setFormData({ ...formData, adaptations: e.target.value })} className="min-h-[70px] rounded-xl bg-slate-50 text-sm" />
              </div>
            </div>

            <div className="space-y-3 md:space-y-4 border-t pt-4 md:pt-6">
              <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
                <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm md:text-base"><LayoutList className="w-4 h-4 md:w-5 md:h-5 text-primary" />מטרות שנתיות (תל"א)</h3>
                <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
                  <GoalBankDialog onSelect={(goal) => addGoal(goal)} profession={therapistProfession} />
                  <Button type="button" variant="ghost" size="sm" onClick={() => addGoal()} className="text-primary gap-1 text-xs md:text-sm"><Plus className="w-4 h-4" />הוסף מטרה</Button>
                </div>
              </div>
              <div className="space-y-3">
                {yearlyGoals.map((goal) => (
                  <div key={goal.id} className="flex items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                    <Input placeholder="תאר את המטרה..." value={goal.description} onChange={(e) => updateGoal(goal.id, e.target.value)} className="flex-1 bg-white border-none h-10 text-xs md:text-sm" />
                    <Button type="button" variant="ghost" size="icon" onClick={() => removeGoal(goal.id)} className="text-red-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-4 md:pt-6 sticky bottom-0 bg-white pb-2">
              <Button type="submit" className="flex-1 h-11 md:h-12 text-base md:text-lg shadow-lg shadow-primary/20 rounded-2xl order-1 sm:order-2" disabled={loading}><Save className="w-4 h-4 md:w-5 md:h-5 ml-2" />{loading ? "שומר..." : "שמור פרופיל והכן לתל\"א"}</Button>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} className="h-11 md:h-12 rounded-2xl text-sm md:text-base order-2 sm:order-1">ביטול</Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default EditChildDialog;