"use client";

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { 
  UserCog, 
  Save, 
  Activity, 
  Plus,
  Trash2,
  LayoutList,
  Wand2,
  MessageSquare,
  Lock
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';
import { Child, YearlyGoal, ScheduleItem } from '@/lib/models';
import GoalBankDialog from './GoalBankDialog';

interface EditChildDialogProps {
  child: Child;
  onSuccess: () => void;
  trigger?: React.ReactNode;
}

const functionalOptions = {
  sensory: {
    label: "ויסות חושי",
    options: ["מאוזן ותואם גיל", "רגישות יתר למגע", "תת-רגישות למגע", "חיפוש תנועה אינטנסיבי", "הימנעות מתנועה", "קושי בוויסות כוח", "חיפוש גרייה עמוקה", "רגישות לרעש", "רגישות לאור", "בררנות אכילה", "קושי בתכנון תנועה", "מוצפות חושית", "קושי במודעות גוף", "תגובתיות רגשית"]
  },
  motorGross: {
    label: "מוטוריקה גסה",
    options: ["תואם גיל", "יציבה וזקיפות", "שיווי משקל סטטי/דינמי", "תיאום עין-יד/רגל", "כוח שריר וחגורת כתפיים", "חציית קו אמצע", "סרבול מוטורי", "תיאום דו-צדדי", "קושי בתכנון רצף תנועתי", "סיבולת שרירית נמוכה"]
  },
  motorFine: {
    label: "מוטוריקה עדינה",
    options: ["תואם גיל", "אחיזת עיפרון", "הפרדת תנועה באצבעות", "כוח כף יד", "דיוק מוטורי", "גזירה לאורך קו", "מניפולציה בתוך היד", "העתקת צורות/אותיות", "תיאום עין-יד", "קצב כתיבה איטי"]
  },
  social: {
    label: "חברתי-רגשי",
    options: ["תקשורתי ומותאם", "יוזמה חברתית", "הבנת קודים חברתיים", "משחק משותף/תורות", "דחיית סיפוקים", "התמודדות עם תסכול/הפסד", "ביטחון עצמי", "הבעת רגשות מותאמת", "זקוק לתיווך חברתי", "קושי בפתרון קונפליקטים"]
  },
  cognitive: {
    label: "קוגניטיבי",
    options: ["תואם גיל", "קשב וריכוז", "זיכרון עבודה", "תפקודים ניהוליים", "תפיסה חזותית", "פתרון בעיות", "גמישות מחשבתית", "קצב עיבוד מידע", "קושי במעברים", "זקוק לחזרתיות רבה"]
  },
  adl: {
    label: "עצמאי (ADL)",
    options: ["עצמאי לחלוטין", "עצמאות בלבוש", "אכילה עצמאית", "היגיינה אישית", "התארגנות עם ציוד", "ניידות במרחב", "זקוק לתזכורות רבות", "תלותי במבוגר", "קושי בארגון סביבה", "קושי בניהול זמן"]
  }
};

const EditChildDialog = ({ child, onSuccess, trigger }: EditChildDialogProps) => {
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

  useEffect(() => {
    if (open) {
      setFormData({
        name: child.name, gender: child.gender || 'זכר', age: child.age.toString(), diagnosis: child.diagnosis || '', background: child.background || '',
        sensory: child.sensoryStatus ? child.sensoryStatus.split(', ') : [], sensoryNotes: child.sensoryNotes || '',
        motorGross: child.motorGrossStatus ? child.motorGrossStatus.split(', ') : [], motorGrossNotes: child.motorGrossNotes || '',
        motorFine: child.motorFineStatus ? child.motorFineStatus.split(', ') : [], motorFineNotes: child.motorFineNotes || '',
        social: child.socialStatus ? child.socialStatus.split(', ') : [], socialNotes: child.socialNotes || '',
        cognitive: child.cognitiveStatus ? child.cognitiveStatus.split(', ') : [], cognitiveNotes: child.cognitiveNotes || '',
        adl: child.adlStatus ? child.adlStatus.split(', ') : [], adlNotes: child.adlNotes || '',
        strengths: child.strengths || '', adaptations: child.adaptations || ''
      });
      setYearlyGoals(child.yearlyGoals || []);
      setSchedule(child.schedule || []);
    }
  }, [open, child]);

  const toggleOption = (field: keyof typeof formData, option: string) => {
    if (child.isLocked) return;
    const current = formData[field] as string[];
    if (current.includes(option)) {
      setFormData({ ...formData, [field]: current.filter(o => o !== option) });
    } else {
      setFormData({ ...formData, [field]: [...current, option] });
    }
  };

  const addGoal = (description: string = '') => {
    if (child.isLocked) return;
    setYearlyGoals([...yearlyGoals, { id: crypto.randomUUID(), description, status: 'not_started', category: 'כללי' }]);
  };

  const updateGoal = (id: string, text: string) => {
    if (child.isLocked) return;
    setYearlyGoals(yearlyGoals.map(g => g.id === id ? { ...g, description: text } : g));
  };

  const removeGoal = (id: string) => {
    if (child.isLocked) return;
    setYearlyGoals(yearlyGoals.filter(g => g.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (child.isLocked) return;
    setLoading(true);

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

    if (error) showError("שגיאה בעדכון הפרופיל");
    else { showSuccess("הפרופיל עודכן בהצלחה!"); setOpen(false); onSuccess(); }
    setLoading(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || <Button variant="outline" size="sm" className="gap-2 rounded-xl border-primary/20 text-primary hover:bg-primary/5 text-xs md:text-sm"><UserCog className="w-4 h-4" />עריכת פרופיל מלא</Button>}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[950px] w-[95vw] max-h-[90vh] overflow-y-auto p-0" dir="rtl">
        <div className="p-3 md:p-8 space-y-6 md:space-y-8">
          <DialogHeader>
            <DialogTitle className="text-xl md:text-2xl font-bold text-right flex items-center gap-2"><Wand2 className="text-primary w-5 h-5 md:w-6 md:h-6" />בניית פרופיל חכם להפקת תל"א</DialogTitle>
            <DialogDescription className="text-slate-500 text-right text-xs md:text-sm">{child.isLocked ? "התיק נעול לעריכה." : "מילוי מדויק יאפשר למערכת לבנות תוכנית טיפול מקצועית."}</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-6 md:space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 md:gap-4">
              <div className="space-y-2 md:col-span-2"><Label className="text-xs md:text-sm">שם מלא</Label><Input value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} required disabled={child.isLocked} className="h-10 md:h-11 rounded-xl bg-slate-50 text-sm" /></div>
              <div className="space-y-2"><Label className="text-xs md:text-sm">מגדר</Label><Select value={formData.gender} onValueChange={(v) => setFormData({...formData, gender: v})} disabled={child.isLocked}><SelectTrigger className="h-10 md:h-11 bg-slate-50 rounded-xl text-right flex-row-reverse text-sm"><SelectValue /></SelectTrigger><SelectContent dir="rtl"><SelectItem value="זכר">זכר</SelectItem><SelectItem value="נקבה">נקבה</SelectItem></SelectContent></Select></div>
              <div className="space-y-2"><Label className="text-xs md:text-sm">גיל</Label><Input type="number" value={formData.age} onChange={(e) => setFormData({...formData, age: e.target.value})} required disabled={child.isLocked} className="h-10 md:h-11 rounded-xl bg-slate-50 text-sm" /></div>
            </div>
            
            <div className="space-y-2"><Label className="text-xs md:text-sm">אבחנה פורמלית</Label><Input value={formData.diagnosis} onChange={(e) => setFormData({...formData, diagnosis: e.target.value})} disabled={child.isLocked} className="h-10 md:h-11 rounded-xl bg-slate-50 text-sm" /></div>

            <div className="space-y-4 md:space-y-6 border-t pt-4 md:pt-6">
              <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm md:text-base"><Activity className="w-4 h-4 md:w-5 md:h-5 text-primary" />ניתוח תחומי תפקוד (Baseline)</h3>
              <div className="space-y-6 md:space-y-8">
                {Object.entries(functionalOptions).map(([key, config]) => (
                  <div key={key} className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6 bg-slate-50/50 p-3 md:p-5 rounded-2xl border border-slate-100">
                    <div className="space-y-3 md:space-y-4">
                      <Label className="text-sm md:text-base font-bold text-primary flex items-center gap-2">{config.label}</Label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                        {config.options.map(opt => (
                          <div key={opt} className="flex items-center space-x-2 space-x-reverse group">
                            <Checkbox id={`${key}-${opt}`} checked={(formData as any)[key].includes(opt)} onCheckedChange={() => toggleOption(key as any, opt)} disabled={child.isLocked} />
                            <label htmlFor={`${key}-${opt}`} className={`text-[10px] md:text-xs leading-tight text-slate-600 ${child.isLocked ? '' : 'group-hover:text-primary cursor-pointer'}`}>{opt}</label>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] md:text-xs font-bold text-slate-500 flex items-center gap-1"><MessageSquare className="w-3 h-3" />הערות ידניות ל{config.label}</Label>
                      <Textarea value={(formData as any)[`${key}Notes`]} onChange={(e) => setFormData({...formData, [`${key}Notes`]: e.target.value})} disabled={child.isLocked} className="min-h-[100px] md:min-h-[140px] bg-white border-slate-200 rounded-xl text-xs" />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3 md:space-y-4 border-t pt-4 md:pt-6">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm md:text-base"><LayoutList className="w-4 h-4 md:w-5 md:h-5 text-primary" />מטרות שנתיות (תל"א)</h3>
                {!child.isLocked && (
                  <div className="flex gap-2">
                    <GoalBankDialog onSelect={(goal) => addGoal(goal)} />
                    <Button type="button" variant="ghost" size="sm" onClick={() => addGoal()} className="text-primary gap-1 text-xs md:text-sm"><Plus className="w-4 h-4" />הוסף מטרה</Button>
                  </div>
                )}
              </div>
              <div className="space-y-3">
                {yearlyGoals.map((goal) => (
                  <div key={goal.id} className="flex items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                    <Input placeholder="תאר את המטרה..." value={goal.description} onChange={(e) => updateGoal(goal.id, e.target.value)} disabled={child.isLocked} className="flex-1 bg-white border-none h-10 text-xs md:text-sm" />
                    {!child.isLocked && <Button type="button" variant="ghost" size="icon" onClick={() => removeGoal(goal.id)} className="text-red-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></Button>}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-4 md:pt-6 sticky bottom-0 bg-white pb-2">
              {!child.isLocked ? (
                <><Button type="submit" className="flex-1 h-11 md:h-12 text-base md:text-lg shadow-lg shadow-primary/20 rounded-2xl order-1 sm:order-2" disabled={loading}><Save className="w-4 h-4 md:w-5 md:h-5 ml-2" />{loading ? "שומר..." : "שמור פרופיל והכן לתל\"א"}</Button><Button type="button" variant="outline" onClick={() => setOpen(false)} className="h-11 md:h-12 rounded-2xl text-sm md:text-base order-2 sm:order-1">ביטול</Button></>
              ) : (
                <Button type="button" onClick={() => setOpen(false)} className="w-full h-11 md:h-12 text-base md:text-lg rounded-2xl gap-2"><Lock className="w-4 h-4 md:w-5 md:h-5" />התיק נעול - סגור תצוגה</Button>
              )}
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default EditChildDialog;