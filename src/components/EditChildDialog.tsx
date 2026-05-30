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
  Star, 
  Target, 
  Info, 
  Activity, 
  Plus,
  Trash2,
  LayoutList,
  Wand2,
  Calendar,
  MessageSquare,
  FileUp,
  Paperclip,
  Loader2,
  Lock
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';
import { Child, YearlyGoal, ScheduleItem } from '@/lib/models';

interface EditChildDialogProps {
  child: Child;
  onSuccess: () => void;
  trigger?: React.ReactNode;
}

const days = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי"];

const functionalOptions = {
  sensory: {
    label: "ויסות חושי",
    options: [
      "מאוזן ותואם גיל", 
      "רגישות יתר למגע (טקטילי)", 
      "תת-רגישות למגע",
      "חיפוש תנועה אינטנסיבי (וסטיבולרי)", 
      "הימנעות מתנועה/פחד מגובה",
      "קושי בוויסות כוח (פרופריוספציה)", 
      "חיפוש גרייה עמוקה/לחיצות",
      "רגישות לרעש/קולות פתאומיים", 
      "רגישות לאור/גירוי חזותי", 
      "בררנות אכילה/רגישות אוראלית", 
      "קושי בתכנון תנועה (דיספרקסיה)",
      "מוצפות חושית במרחב הומה",
      "קושי במודעות גוף",
      "תגובתיות רגשית לגירויים חושיים"
    ]
  },
  motorGross: {
    label: "מוטוריקה גסה",
    options: [
      "תואם גיל", 
      "יציבה וזקיפות (טונוס)", 
      "שיווי משקל סטטי/דינמי", 
      "תיאום עין-יד/רגל", 
      "כוח שריר וחגורת כתפיים", 
      "חציית קו אמצע", 
      "סרבול מוטורי", 
      "תיאום דו-צדדי",
      "קושי בתכנון רצף תנועתי",
      "סיבולת שרירית נמוכה"
    ]
  },
  motorFine: {
    label: "מוטוריקה עדינה",
    options: [
      "תואם גיל", 
      "אחיזת עיפרון (לא פונקציונלית)", 
      "הפרדת תנועה באצבעות", 
      "כוח כף יד (לחיצה/גזירה)", 
      "דיוק מוטורי וגרפימוטוריקה", 
      "גזירה לאורך קו", 
      "מניפולציה בתוך היד", 
      "העתקת צורות/אותיות",
      "תיאום עין-יד (דיוק)",
      "קצב כתיבה איטי"
    ]
  },
  social: {
    label: "חברתי-רגשי",
    options: [
      "תקשורתי ומותאם", 
      "יוזמה חברתית", 
      "הבנת קודים חברתיים", 
      "משחק משותף/תורות", 
      "דחיית סיפוקים", 
      "התמודדות עם תסכול/הפסד", 
      "ביטחון עצמי ותחושת מסוגלות", 
      "הבעת רגשות מותאמת",
      "זקוק לתיווך חברתי רב",
      "קושי בפתרון קונפליקטים"
    ]
  },
  cognitive: {
    label: "קוגניטיבי",
    options: [
      "תואם גיל", 
      "קשב וריכוז (מוסחות)", 
      "זיכרון עבודה", 
      "תפקודים ניהוליים (ארגון/תכנון)", 
      "תפיסה חזותית ומרחבית", 
      "פתרון בעיות", 
      "גמישות מחשבתית", 
      "קצב עיבוד מידע",
      "קושי במעברים בין משימות",
      "זקוק לחזרתיות רבה"
    ]
  },
  adl: {
    label: "עצמאי (ADL)",
    options: [
      "עצמאי לחלוטין", 
      "עצמאות בלבוש (כפתורים/שרוכים)", 
      "אכילה עצמאית ושימוש בסכו\"ם", 
      "היגיינה אישית (שירותים/שטיפה)", 
      "התארגנות עם ציוד אישי (תיק)", 
      "ניידות במרחב (התמצאות)", 
      "זקוק לתזכורות רבות", 
      "תלותי במבוגר",
      "קושי בארגון סביבת עבודה",
      "קושי בניהול זמן"
    ]
  }
};

const EditChildDialog = ({ child, onSuccess, trigger }: EditChildDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [files, setFiles] = useState<any[]>([]);
  const [formData, setFormData] = useState({
    name: '',
    gender: 'זכר',
    age: '',
    diagnosis: '',
    background: '',
    sensory: [] as string[],
    sensoryNotes: '',
    motorGross: [] as string[],
    motorGrossNotes: '',
    motorFine: [] as string[],
    motorFineNotes: '',
    social: [] as string[],
    socialNotes: '',
    cognitive: [] as string[],
    cognitiveNotes: '',
    adl: [] as string[],
    adlNotes: '',
    strengths: '',
    adaptations: ''
  });
  const [yearlyGoals, setYearlyGoals] = useState<YearlyGoal[]>([]);
  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);

  useEffect(() => {
    if (open) {
      setFormData({
        name: child.name,
        gender: child.gender || 'זכר',
        age: child.age.toString(),
        diagnosis: child.diagnosis || '',
        background: child.background || '',
        sensory: child.sensoryStatus ? child.sensoryStatus.split(', ') : [],
        sensoryNotes: child.sensoryNotes || '',
        motorGross: child.motorGrossStatus ? child.motorGrossStatus.split(', ') : [],
        motorGrossNotes: child.motorGrossNotes || '',
        motorFine: child.motorFineStatus ? child.motorFineStatus.split(', ') : [],
        motorFineNotes: child.motorFineNotes || '',
        social: child.socialStatus ? child.socialStatus.split(', ') : [],
        socialNotes: child.socialNotes || '',
        cognitive: child.cognitiveStatus ? child.cognitiveStatus.split(', ') : [],
        cognitiveNotes: child.cognitiveNotes || '',
        adl: child.adlStatus ? child.adlStatus.split(', ') : [],
        adlNotes: child.adlNotes || '',
        strengths: child.strengths || '',
        adaptations: child.adaptations || ''
      });
      setYearlyGoals(child.yearlyGoals || []);
      setSchedule(child.schedule || []);
      fetchFiles();
    }
  }, [open, child]);

  const fetchFiles = async () => {
    const { data } = await supabase.from('child_files').select('*').eq('child_id', child.id);
    setFiles(data || []);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (child.isLocked) return;
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const { error } = await supabase.from('child_files').insert({
        child_id: child.id,
        file_name: file.name,
        file_url: URL.createObjectURL(file),
        file_type: file.type
      });

      if (error) throw error;
      showSuccess("הקובץ הועלה בהצלחה");
      fetchFiles();
    } catch (err) {
      showError("שגיאה בהעלאת הקובץ");
    } finally {
      setUploading(false);
    }
  };

  const deleteFile = async (id: string) => {
    if (child.isLocked) return;
    const { error } = await supabase.from('child_files').delete().eq('id', id);
    if (!error) {
      setFiles(files.filter(f => f.id !== id));
      showSuccess("הקובץ נמחק");
    }
  };

  const toggleOption = (field: keyof typeof formData, option: string) => {
    if (child.isLocked) return;
    const current = formData[field] as string[];
    if (current.includes(option)) {
      setFormData({ ...formData, [field]: current.filter(o => o !== option) });
    } else {
      setFormData({ ...formData, [field]: [...current, option] });
    }
  };

  const addGoal = () => {
    if (child.isLocked) return;
    setYearlyGoals([...yearlyGoals, { id: crypto.randomUUID(), description: '', status: 'not_started', category: 'כללי' }]);
  };

  const updateGoal = (id: string, text: string) => {
    if (child.isLocked) return;
    setYearlyGoals(yearlyGoals.map(g => g.id === id ? { ...g, description: text } : g));
  };

  const removeGoal = (id: string) => {
    if (child.isLocked) return;
    setYearlyGoals(yearlyGoals.filter(g => g.id !== id));
  };

  const addScheduleItem = () => {
    if (child.isLocked) return;
    setSchedule([...schedule, { day: 'ראשון', startTime: '08:00', endTime: '08:45' }]);
  };

  const updateScheduleItem = (index: number, field: keyof ScheduleItem, value: string) => {
    if (child.isLocked) return;
    const newSchedule = [...schedule];
    newSchedule[index] = { ...newSchedule[index], [field]: value };
    setSchedule(newSchedule);
  };

  const removeScheduleItem = (index: number) => {
    if (child.isLocked) return;
    setSchedule(schedule.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (child.isLocked) return;
    setLoading(true);

    const { error } = await supabase
      .from('children')
      .update({ 
        name: formData.name, 
        gender: formData.gender,
        age: parseInt(formData.age),
        diagnosis: formData.diagnosis,
        background: formData.background,
        sensory_status: formData.sensory.join(', '),
        sensory_notes: formData.sensoryNotes,
        motor_gross_status: formData.motorGross.join(', '),
        motor_gross_notes: formData.motorGrossNotes,
        motor_fine_status: formData.motorFine.join(', '),
        motor_fine_notes: formData.motorFineNotes,
        social_status: formData.social.join(', '),
        social_notes: formData.socialNotes,
        cognitive_status: formData.cognitive.join(', '),
        cognitive_notes: formData.cognitiveNotes,
        adl_status: formData.adl.join(', '),
        adl_notes: formData.adlNotes,
        strengths: formData.strengths,
        adaptations: formData.adaptations,
        yearly_goals: yearlyGoals,
        schedule: schedule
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
        {trigger || (
          <Button variant="outline" size="sm" className="gap-2 rounded-xl border-primary/20 text-primary hover:bg-primary/5">
            <UserCog className="w-4 h-4" />
            עריכת פרופיל מלא
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[950px] w-[95vw] max-h-[90vh] overflow-y-auto p-0" dir="rtl">
        <div className="p-4 md:p-8 space-y-8">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold text-right flex items-center gap-2">
              <Wand2 className="text-primary" />
              בניית פרופיל חכם להפקת תל"א
            </DialogTitle>
            <DialogDescription className="text-slate-500 text-right">
              {child.isLocked ? "התיק נעול לעריכה. יש לפתוח את הנעילה בתיק המטופל כדי לבצע שינויים." : "מילוי מדויק של השדות יאפשר למערכת לבנות תוכנית טיפול הוגנת, מותאמת אישית ומקצועית."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-8">
            {/* Basic Info */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="space-y-2 md:col-span-2">
                <Label>שם מלא</Label>
                <Input value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} required disabled={child.isLocked} className="h-11 rounded-xl bg-slate-50" />
              </div>
              <div className="space-y-2">
                <Label>מגדר</Label>
                <Select value={formData.gender} onValueChange={(v) => setFormData({...formData, gender: v})} disabled={child.isLocked}>
                  <SelectTrigger className="h-11 bg-slate-50 rounded-xl text-right flex-row-reverse">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent dir="rtl">
                    <SelectItem value="זכר">זכר</SelectItem>
                    <SelectItem value="נקבה">נקבה</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>גיל</Label>
                <Input type="number" value={formData.age} onChange={(e) => setFormData({...formData, age: e.target.value})} required disabled={child.isLocked} className="h-11 rounded-xl bg-slate-50" />
              </div>
            </div>
            
            <div className="space-y-2">
              <Label>אבחנה פורמלית</Label>
              <Input value={formData.diagnosis} onChange={(e) => setFormData({...formData, diagnosis: e.target.value})} disabled={child.isLocked} className="h-11 rounded-xl bg-slate-50" />
            </div>

            {/* Functional Analysis */}
            <div className="space-y-6 border-t pt-6">
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <Activity className="w-5 h-5 text-primary" />
                ניתוח תחומי תפקוד (Baseline)
              </h3>
              
              <div className="space-y-8">
                {Object.entries(functionalOptions).map(([key, config]) => (
                  <div key={key} className="grid grid-cols-1 lg:grid-cols-2 gap-6 bg-slate-50/50 p-5 rounded-2xl border border-slate-100">
                    <div className="space-y-4">
                      <Label className="text-base font-bold text-primary flex items-center gap-2">
                        {config.label}
                      </Label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                        {config.options.map(opt => (
                          <div key={opt} className="flex items-center space-x-2 space-x-reverse group">
                            <Checkbox 
                              id={`${key}-${opt}`} 
                              checked={(formData as any)[key].includes(opt)}
                              onCheckedChange={() => toggleOption(key as any, opt)}
                              disabled={child.isLocked}
                              className="data-[state=checked]:bg-primary"
                            />
                            <label 
                              htmlFor={`${key}-${opt}`}
                              className={`text-xs leading-tight text-slate-600 ${child.isLocked ? '' : 'group-hover:text-primary cursor-pointer'} transition-colors`}
                            >
                              {opt}
                            </label>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs font-bold text-slate-500 flex items-center gap-1">
                        <MessageSquare className="w-3 h-3" />
                        הערות ידניות ותצפיות ל{config.label}
                      </Label>
                      <Textarea 
                        value={(formData as any)[`${key}Notes`]}
                        onChange={(e) => setFormData({...formData, [`${key}Notes`]: e.target.value})}
                        disabled={child.isLocked}
                        placeholder={`פרט כאן דוגמאות ספציפיות...`}
                        className="min-h-[140px] bg-white border-slate-200 rounded-xl text-xs leading-relaxed"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Yearly Goals */}
            <div className="space-y-4 border-t pt-6">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <LayoutList className="w-5 h-5 text-primary" />
                  מטרות שנתיות (תל"א)
                </h3>
                {!child.isLocked && (
                  <Button type="button" variant="ghost" size="sm" onClick={addGoal} className="text-primary gap-1">
                    <Plus className="w-4 h-4" />
                    הוסף מטרה
                  </Button>
                )}
              </div>
              <div className="space-y-3">
                {yearlyGoals.map((goal) => (
                  <div key={goal.id} className="flex items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                    <Input 
                      placeholder="תאר את המטרה..." 
                      value={goal.description} 
                      onChange={(e) => updateGoal(goal.id, e.target.value)}
                      disabled={child.isLocked}
                      className="flex-1 bg-white border-none h-10"
                    />
                    {!child.isLocked && (
                      <Button type="button" variant="ghost" size="icon" onClick={() => removeGoal(goal.id)} className="text-red-400 hover:text-red-600">
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-6 sticky bottom-0 bg-white pb-2">
              {!child.isLocked ? (
                <>
                  <Button type="submit" className="flex-1 h-12 text-lg shadow-lg shadow-primary/20 rounded-2xl order-1 sm:order-2" disabled={loading}>
                    <Save className="w-5 h-5 ml-2" />
                    {loading ? "שומר..." : "שמור פרופיל והכן לתל\"א"}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setOpen(false)} className="h-12 rounded-2xl order-2 sm:order-1">
                    ביטול
                  </Button>
                </>
              ) : (
                <Button type="button" onClick={() => setOpen(false)} className="w-full h-12 text-lg rounded-2xl gap-2">
                  <Lock className="w-5 h-5" />
                  התיק נעול - סגור תצוגה
                </Button>
              )}
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default EditChildDialog;