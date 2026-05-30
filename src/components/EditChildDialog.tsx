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
  Loader2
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
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      // הערה: במערכת אמיתית נשתמש ב-Supabase Storage. כאן נשמור את שם הקובץ כדמו.
      const { error } = await supabase.from('child_files').insert({
        child_id: child.id,
        file_name: file.name,
        file_url: URL.createObjectURL(file), // דמו בלבד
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
    const { error } = await supabase.from('child_files').delete().eq('id', id);
    if (!error) {
      setFiles(files.filter(f => f.id !== id));
      showSuccess("הקובץ נמחק");
    }
  };

  const toggleOption = (field: keyof typeof formData, option: string) => {
    const current = formData[field] as string[];
    if (current.includes(option)) {
      setFormData({ ...formData, [field]: current.filter(o => o !== option) });
    } else {
      setFormData({ ...formData, [field]: [...current, option] });
    }
  };

  const addGoal = () => {
    setYearlyGoals([...yearlyGoals, { id: crypto.randomUUID(), description: '', status: 'not_started', category: 'כללי' }]);
  };

  const updateGoal = (id: string, text: string) => {
    setYearlyGoals(yearlyGoals.map(g => g.id === id ? { ...g, description: text } : g));
  };

  const removeGoal = (id: string) => {
    setYearlyGoals(yearlyGoals.filter(g => g.id !== id));
  };

  const addScheduleItem = () => {
    setSchedule([...schedule, { day: 'ראשון', startTime: '08:00', endTime: '08:45' }]);
  };

  const updateScheduleItem = (index: number, field: keyof ScheduleItem, value: string) => {
    const newSchedule = [...schedule];
    newSchedule[index] = { ...newSchedule[index], [field]: value };
    setSchedule(newSchedule);
  };

  const removeScheduleItem = (index: number) => {
    setSchedule(schedule.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
              מילוי מדויק של השדות יאפשר למערכת לבנות תוכנית טיפול הוגנת, מותאמת אישית ומקצועית לאורך כל השנה.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-8">
            {/* Basic Info */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="space-y-2 md:col-span-2">
                <Label>שם מלא</Label>
                <Input value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} required className="h-11 rounded-xl bg-slate-50" />
              </div>
              <div className="space-y-2">
                <Label>מגדר</Label>
                <Select value={formData.gender} onValueChange={(v) => setFormData({...formData, gender: v})}>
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
                <Input type="number" value={formData.age} onChange={(e) => setFormData({...formData, age: e.target.value})} required className="h-11 rounded-xl bg-slate-50" />
              </div>
            </div>
            
            <div className="space-y-2">
              <Label>אבחנה פורמלית</Label>
              <Input value={formData.diagnosis} onChange={(e) => setFormData({...formData, diagnosis: e.target.value})} className="h-11 rounded-xl bg-slate-50" />
            </div>

            {/* Functional Analysis - Enhanced */}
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
                        <span className="text-[10px] font-normal text-slate-400">(בחירה מרובה)</span>
                      </Label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                        {config.options.map(opt => (
                          <div key={opt} className="flex items-center space-x-2 space-x-reverse group">
                            <Checkbox 
                              id={`${key}-${opt}`} 
                              checked={(formData as any)[key].includes(opt)}
                              onCheckedChange={() => toggleOption(key as any, opt)}
                              className="data-[state=checked]:bg-primary"
                            />
                            <label 
                              htmlFor={`${key}-${opt}`}
                              className="text-xs leading-tight text-slate-600 group-hover:text-primary cursor-pointer transition-colors"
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
                        placeholder={`פרט כאן דוגמאות ספציפיות, רמת תמיכה נדרשת או תצפיות מהקליניקה בתחום ה${config.label}...`}
                        className="min-h-[140px] bg-white border-slate-200 rounded-xl text-xs leading-relaxed"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* File Upload Section */}
            <div className="space-y-4 border-t pt-6">
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <Paperclip className="w-5 h-5 text-primary" />
                מסמכים וקבצים מצורפים
              </h3>
              <div className="bg-slate-50 p-6 rounded-2xl border border-dashed border-slate-200 text-center space-y-4">
                <div className="flex flex-col items-center gap-2">
                  <FileUp className="w-8 h-8 text-slate-300" />
                  <p className="text-sm text-slate-500">העלה אבחונים קודמים, הפניות או דפי עבודה סרוקים</p>
                </div>
                <div className="flex justify-center">
                  <Label htmlFor="file-upload" className="cursor-pointer">
                    <div className="bg-white border border-slate-200 px-4 py-2 rounded-xl text-sm font-bold hover:bg-slate-50 transition-colors flex items-center gap-2">
                      {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                      בחר קובץ להעלאה
                    </div>
                    <input id="file-upload" type="file" className="hidden" onChange={handleFileUpload} disabled={uploading} />
                  </Label>
                </div>
                
                {files.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 text-right">
                    {files.map(file => (
                      <div key={file.id} className="bg-white p-3 rounded-xl border border-slate-100 flex items-center justify-between">
                        <div className="flex items-center gap-2 overflow-hidden">
                          <Paperclip className="w-3 h-3 text-primary shrink-0" />
                          <span className="text-xs font-medium truncate">{file.file_name}</span>
                        </div>
                        <Button type="button" variant="ghost" size="icon" onClick={() => deleteFile(file.id)} className="text-red-400 h-8 w-8">
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Schedule Section */}
            <div className="space-y-4 border-t pt-6">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-primary" />
                  לוח מפגשים שבועי קבוע
                </h3>
                <Button type="button" variant="ghost" size="sm" onClick={addScheduleItem} className="text-primary gap-1">
                  <Plus className="w-4 h-4" />
                  הוסף מועד
                </Button>
              </div>
              <div className="space-y-3">
                {schedule.map((item, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                    <Select value={item.day} onValueChange={(v) => updateScheduleItem(idx, 'day', v)}>
                      <SelectTrigger className="w-32 h-10 bg-white border-none text-right flex-row-reverse">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent dir="rtl">
                        {days.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <div className="flex items-center gap-2">
                      <Input type="time" value={item.startTime} onChange={(e) => updateScheduleItem(idx, 'startTime', e.target.value)} className="w-32 h-10 bg-white border-none" />
                      <span className="text-slate-400">-</span>
                      <Input type="time" value={item.endTime} onChange={(e) => updateScheduleItem(idx, 'endTime', e.target.value)} className="w-32 h-10 bg-white border-none" />
                    </div>
                    <Button type="button" variant="ghost" size="icon" onClick={() => removeScheduleItem(idx)} className="text-red-400 hover:text-red-600 mr-auto">
                      <Trash2 className="w-4 h-4" />
                    </Button>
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
                <Button type="button" variant="ghost" size="sm" onClick={addGoal} className="text-primary gap-1">
                  <Plus className="w-4 h-4" />
                  הוסף מטרה
                </Button>
              </div>
              <div className="space-y-3">
                {yearlyGoals.map((goal) => (
                  <div key={goal.id} className="flex items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                    <Input 
                      placeholder="תאר את המטרה (למשל: שיפור אחיזת פינצטה)" 
                      value={goal.description} 
                      onChange={(e) => updateGoal(goal.id, e.target.value)}
                      className="flex-1 bg-white border-none h-10"
                    />
                    <Button type="button" variant="ghost" size="icon" onClick={() => removeGoal(goal.id)} className="text-red-400 hover:text-red-600">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            {/* Strengths & Adaptations */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border-t pt-6">
              <div className="space-y-2">
                <Label className="flex items-center gap-2 font-bold text-green-700">
                  <Star className="w-4 h-4" />
                  חוזקות ומשאבים (לשימוש בטיפול)
                </Label>
                <Textarea 
                  value={formData.strengths} 
                  onChange={(e) => setFormData({...formData, strengths: e.target.value})}
                  placeholder="מה מניע את הילד? מה הוא אוהב? מהן היכולות הבולטות שלו?"
                  className="min-h-[100px] rounded-xl bg-green-50/30 border-green-100 leading-relaxed"
                />
              </div>
              <div className="space-y-2">
                <Label className="flex items-center gap-2 font-bold text-blue-700">
                  <Info className="w-4 h-4" />
                  התאמות וסביבה טיפולית
                </Label>
                <Textarea 
                  value={formData.adaptations} 
                  onChange={(e) => setFormData({...formData, adaptations: e.target.value})}
                  placeholder="אילו כלים, עזרים או התאמות סביבתיות נדרשות להצלחת הטיפול?"
                  className="min-h-[100px] rounded-xl bg-blue-50/30 border-blue-100 leading-relaxed"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-6 sticky bottom-0 bg-white pb-2">
              <Button type="submit" className="flex-1 h-12 text-lg shadow-lg shadow-primary/20 rounded-2xl order-1 sm:order-2" disabled={loading}>
                <Save className="w-5 h-5 ml-2" />
                {loading ? "שומר..." : "שמור פרופיל והכן לתל\"א"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} className="h-12 rounded-2xl order-2 sm:order-1">
                ביטול
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default EditChildDialog;