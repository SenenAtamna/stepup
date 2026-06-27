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
import { getProfessionFormConfig } from '@/utils/profession-form-config';

interface EditChildDialogProps {
  child: Child;
  onSuccess: () => void;
  trigger?: React.ReactNode;
  /** Therapist's profession — controls which form fields are shown */
  therapistProfession?: string | null;
}

const EditChildDialog = ({ child, onSuccess, trigger, therapistProfession }: EditChildDialogProps) => {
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
    strengths: '', adaptations: ''
  });
  const [yearlyGoals, setYearlyGoals] = useState<YearlyGoal[]>([]);
  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);

  // Get profession-specific form configuration
  const formConfig = getProfessionFormConfig(therapistProfession);

  useEffect(() => {
    if (open) {
      setFormData({
        name: child.name, gender: child.gender || 'זכר', age: child.age.toString(), diagnosis: child.diagnosis || '', background: child.background || '',
        sensory: child.sensoryStatus ? child.sensoryStatus.split(', ').filter(Boolean) : [], sensoryNotes: child.sensoryNotes || '',
        motorGross: child.motorGrossStatus ? child.motorGrossStatus.split(', ').filter(Boolean) : [], motorGrossNotes: child.motorGrossNotes || '',
        motorFine: child.motorFineStatus ? child.motorFineStatus.split(', ').filter(Boolean) : [], motorFineNotes: child.motorFineNotes || '',
        social: child.socialStatus ? child.socialStatus.split(', ').filter(Boolean) : [], socialNotes: child.socialNotes || '',
        cognitive: child.cognitiveStatus ? child.cognitiveStatus.split(', ').filter(Boolean) : [], cognitiveNotes: child.cognitiveNotes || '',
        adl: child.adlStatus ? child.adlStatus.split(', ').filter(Boolean) : [], adlNotes: child.adlNotes || '',
        strengths: child.strengths || '', adaptations: child.adaptations || ''
      });
      setYearlyGoals(child.yearlyGoals || []);
      setSchedule(child.schedule || []);
    }
  }, [open, child]);

  const toggleOption = (field: keyof typeof formData, option: string) => {
    const current = formData[field] as string[];
    if (current.includes(option)) {
      setFormData({ ...formData, [field]: current.filter(o => o !== option) });
    } else {
      setFormData({ ...formData, [field]: [...current, option] });
    }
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

    // Detect changes to log in chat history
    const changes: string[] = [];
    if (formData.name !== child.name) changes.push(`שם מלא: ${formData.name}`);
    if (formData.gender !== (child.gender || 'זכר')) changes.push(`מגדר: ${formData.gender}`);
    if (parseInt(formData.age) !== child.age) changes.push(`גיל: ${formData.age}`);
    if (formData.diagnosis !== (child.diagnosis || '')) changes.push(`אבחנה פורמלית: ${formData.diagnosis || 'אין'}`);
    if (formData.background !== (child.background || '')) changes.push(`רקע כללי: ${formData.background || 'אין'}`);
    
    const sensoryStr = formData.sensory.join(', ');
    if (sensoryStr !== (child.sensoryStatus || '')) changes.push(`קשיים תחושתיים: ${sensoryStr || 'אין'}`);
    if (formData.sensoryNotes !== (child.sensoryNotes || '')) changes.push(`הערות תחושה: ${formData.sensoryNotes || 'אין'}`);
    
    const motorGrossStr = formData.motorGross.join(', ');
    if (motorGrossStr !== (child.motorGrossStatus || '')) changes.push(`מוטוריקה גסה: ${motorGrossStr || 'אין'}`);
    if (formData.motorGrossNotes !== (child.motorGrossNotes || '')) changes.push(`הערות מוטוריקה גסה: ${formData.motorGrossNotes || 'אין'}`);
    
    const motorFineStr = formData.motorFine.join(', ');
    if (motorFineStr !== (child.motorFineStatus || '')) changes.push(`מוטוריקה עדינה: ${motorFineStr || 'אין'}`);
    if (formData.motorFineNotes !== (child.motorFineNotes || '')) changes.push(`הערות מוטוריקה עדינה: ${formData.motorFineNotes || 'אין'}`);
    
    const socialStr = formData.social.join(', ');
    if (socialStr !== (child.socialStatus || '')) changes.push(`תפקוד חברתי: ${socialStr || 'אין'}`);
    if (formData.socialNotes !== (child.socialNotes || '')) changes.push(`הערות תפקוד חברתי: ${formData.socialNotes || 'אין'}`);
    
    const cognitiveStr = formData.cognitive.join(', ');
    if (cognitiveStr !== (child.cognitiveStatus || '')) changes.push(`תפקוד קוגניטיבי: ${cognitiveStr || 'אין'}`);
    if (formData.cognitiveNotes !== (child.cognitiveNotes || '')) changes.push(`הערות קוגניטיבי: ${formData.cognitiveNotes || 'אין'}`);
    
    const adlStr = formData.adl.join(', ');
    if (adlStr !== (child.adlStatus || '')) changes.push(`עצמאות יומיומית (ADL): ${adlStr || 'אין'}`);
    if (formData.adlNotes !== (child.adlNotes || '')) changes.push(`הערות עצמאות יומיומית: ${formData.adlNotes || 'אין'}`);
    
    if (formData.strengths !== (child.strengths || '')) changes.push(`חוזקות: ${formData.strengths || 'אין'}`);
    if (formData.adaptations !== (child.adaptations || '')) changes.push(`התאמות סביבתיות: ${formData.adaptations || 'אין'}`);

    const { error } = await supabase
      .from('children')
      .update({ 
        name: formData.name, gender: formData.gender, age: parseInt(formData.age), diagnosis: formData.diagnosis, background: formData.background,
        sensory_status: formData.sensory.join(', '), sensory_notes: formData.sensoryNotes,
        motor_gross_status: formData.motorGross.join(', '), motor_gross_notes: formData.motorGrossNotes,
        motor_fine_status: formData.motorFine.join(', '), motor_fine_notes: formData.motorFineNotes,
        social_status: formData.social.join(', '), social_notes: formData.socialNotes,
        cognitive_status: formData.cognitive.join(', '), cognitive_notes: formData.cognitiveNotes,
        adl_status: formData.adl.join(', '), adl_notes: formData.adlNotes,
        strengths: formData.strengths, adaptations: formData.adaptations,
        yearly_goals: yearlyGoals, schedule: schedule
      })
      .eq('id', child.id);

    if (error) {
      showError("שגיאה בעדכון הפרופיל");
    } else {
      showSuccess("הפרופיל עודכן בהצלחה!");
      
      // Auto-append changes summary to intake chat messages
      if (changes.length > 0) {
        try {
          const { data: { user } } = await supabase.auth.getUser();
          if (user) {
            const changeSummary = `עדכון פרטי פרופיל בטופס:\n${changes.map(c => `- ${c}`).join('\n')}`;
            await supabase.from('intake_chat_messages').insert({
              child_id: child.id,
              therapist_id: user.id,
              role: 'user',
              content: changeSummary
            });
          }
        } catch (chatErr) {
          console.error("Failed to append changes to intake chat:", chatErr);
        }
      }
      
      setOpen(false);
      onSuccess();
    }
    setLoading(false);
  };

  /** Returns the form state array key for a given domain index (0-5) */
  const getDomainKey = (index: number): keyof typeof formData => {
    const keys: (keyof typeof formData)[] = ['sensory', 'motorGross', 'motorFine', 'social', 'cognitive', 'adl'];
    return keys[index];
  };

  const getDomainNotesKey = (index: number): keyof typeof formData => {
    const keys: (keyof typeof formData)[] = ['sensoryNotes', 'motorGrossNotes', 'motorFineNotes', 'socialNotes', 'cognitiveNotes', 'adlNotes'];
    return keys[index];
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || <Button variant="outline" size="sm" className="gap-2 rounded-xl border-primary/20 text-primary hover:bg-primary/5 text-xs md:text-sm"><UserCog className="w-4 h-4" />עריכת פרופיל מלא</Button>}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[950px] w-[95vw] max-h-[90vh] overflow-y-auto p-0" dir="rtl">
        <div className="p-3 md:p-8 space-y-6 md:space-y-8">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <DialogTitle className="text-xl md:text-2xl font-bold text-right flex items-center gap-2"><Wand2 className="text-primary w-5 h-5 md:w-6 md:h-6" />בניית פרופיל חכם להפקת תל"א</DialogTitle>
              {therapistProfession && (
                <Badge variant="secondary" className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-primary/10 text-primary border-primary/20 whitespace-nowrap">
                  <Stethoscope className="w-3 h-3" />
                  {therapistProfession}
                </Badge>
              )}
            </div>
            <DialogDescription className="text-slate-500 text-right text-xs md:text-sm">מילוי מדויק יאפשר למערכת לבנות תוכנית טיפול מקצועית.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-6 md:space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 md:gap-4">
              <div className="space-y-2 md:col-span-2"><Label className="text-xs md:text-sm">שם מלא</Label><Input value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} required className="h-10 md:h-11 rounded-xl bg-slate-50 text-sm" /></div>
              <div className="space-y-2"><Label className="text-xs md:text-sm">מגדר</Label><Select value={formData.gender} onValueChange={(v) => setFormData({...formData, gender: v})}><SelectTrigger className="h-10 md:h-11 bg-slate-50 rounded-xl text-right flex-row-reverse text-sm"><SelectValue /></SelectTrigger><SelectContent dir="rtl"><SelectItem value="זכר">זכר</SelectItem><SelectItem value="נקבה">נקבה</SelectItem></SelectContent></Select></div>
              <div className="space-y-2"><Label className="text-xs md:text-sm">גיל</Label><Input type="number" value={formData.age} onChange={(e) => setFormData({...formData, age: e.target.value})} required className="h-10 md:h-11 rounded-xl bg-slate-50 text-sm" /></div>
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
                  const stateKey = getDomainKey(index);
                  const notesKey = getDomainNotesKey(index);
                  return (
                    <div key={domain.key + index} className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6 bg-slate-50/50 p-3 md:p-5 rounded-2xl border border-slate-100">
                      <div className="space-y-4">
                        <Label className="text-sm md:text-base font-bold text-primary flex items-center gap-2">{domain.label}</Label>
                        
                        {domain.questions && domain.questions.length > 0 ? (
                          <div className="space-y-3.5">
                            {domain.questions.map((q) => (
                              <div key={q.id} className="space-y-2 bg-white/60 p-3 rounded-xl border border-slate-100/80 shadow-sm">
                                <Label className="text-[11px] md:text-xs font-bold text-slate-800 leading-tight block">{q.text}</Label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5 pt-1">
                                  {q.options.map(opt => (
                                    <div key={opt} className="flex items-start space-x-2 space-x-reverse group">
                                      <Checkbox
                                        id={`${domain.key}-${index}-${q.id}-${opt}`}
                                        checked={(formData[stateKey] as string[]).includes(opt)}
                                        onCheckedChange={() => toggleOption(stateKey, opt)}
                                        className="mt-0.5"
                                      />
                                      <label
                                        htmlFor={`${domain.key}-${index}-${q.id}-${opt}`}
                                        className="text-[10px] md:text-[11px] leading-tight text-slate-600 group-hover:text-primary cursor-pointer"
                                      >
                                        {opt}
                                      </label>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 bg-white/60 p-3 rounded-xl border border-slate-100/80 shadow-sm">
                            {domain.options.map(opt => (
                              <div key={opt} className="flex items-start space-x-2 space-x-reverse group">
                                <Checkbox
                                  id={`${domain.key}-${index}-${opt}`}
                                  checked={(formData[stateKey] as string[]).includes(opt)}
                                  onCheckedChange={() => toggleOption(stateKey, opt)}
                                  className="mt-0.5"
                                />
                                <label
                                  htmlFor={`${domain.key}-${index}-${opt}`}
                                  className="text-[10px] md:text-xs leading-tight text-slate-600 group-hover:text-primary cursor-pointer"
                                >
                                  {opt}
                                </label>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label className="text-[10px] md:text-xs font-bold text-slate-500 flex items-center gap-1">
                          <MessageSquare className="w-3 h-3" />הערות ידניות ל{domain.label}
                        </Label>
                        <Textarea
                          value={formData[notesKey] as string}
                          onChange={(e) => setFormData({...formData, [notesKey]: e.target.value})}
                          className="min-h-[100px] md:min-h-[140px] bg-white border-slate-200 rounded-xl text-xs"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 md:space-y-4 border-t pt-4 md:pt-6">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm md:text-base"><LayoutList className="w-4 h-4 md:w-5 md:h-5 text-primary" />מטרות שנתיות (תל"א)</h3>
                <div className="flex gap-2">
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