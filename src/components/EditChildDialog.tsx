"use client";

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { 
  UserCog, 
  Save, 
  Star, 
  Target, 
  Info, 
  FileUp, 
  Activity, 
  Brain, 
  Users2, 
  HandMetal,
  FileText,
  CheckCircle2
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';
import { Child } from '@/lib/models';

interface EditChildDialogProps {
  child: Child;
  onSuccess: () => void;
  trigger?: React.ReactNode;
}

const functionalOptions = {
  sensory: [
    "מאוזן ותואם גיל",
    "רגישות יתר (הימנעות מגירויים)",
    "תת-רגישות (חיפוש חושי אינטנסיבי)",
    "קושי בוויסות רגשי על רקע חושי",
    "תגובתיות משתנה ותנודתית",
    "קושי בתכנון תנועה (דיספרקסיה)"
  ],
  motorGross: [
    "תואם גיל ומאורגן",
    "עיכוב קל במיומנויות יציבה",
    "קושי בשיווי משקל וקואורדינציה",
    "סרבול מוטורי בולט",
    "טונוס שרירים נמוך (היפוטוניה)",
    "קושי בתכנון רצף תנועתי"
  ],
  motorFine: [
    "תואם גיל ומיומן",
    "קושי באחיזת כלי כתיבה",
    "עיכוב גרפימוטורי (ציור/כתיבה)",
    "קושי במניפולציה של חפצים קטנים",
    "חולשה בשרירי כף היד",
    "קושי בתיאום עין-יד"
  ],
  social: [
    "תקשורתי ויוזם אינטראקציה",
    "קושי בהבנת קודים חברתיים",
    "נמנע או מופנם בסיטואציות קבוצתיות",
    "קושי בוויסות רגשי מול קבוצת השווים",
    "זקוק לתיווך רב במשחק משותף",
    "קושי בפתרון קונפליקטים חברתיים"
  ],
  cognitive: [
    "תואם גיל ולמידה מהירה",
    "קשיי קשב וריכוז (מוסחות גבוהה)",
    "קושי בתפקודים ניהוליים (ארגון/תכנון)",
    "זקוק לחזרתיות רבה ותיווך צמוד",
    "קושי בזיכרון עבודה",
    "קושי בפתרון בעיות והסקת מסקנות"
  ],
  adl: [
    "עצמאי לחלוטין ותואם גיל",
    "זקוק לתזכורות מילוליות בלבד",
    "זקוק לעזרה פיזית חלקית",
    "קושי בהתארגנות (לבוש/אכילה)",
    "זקוק לתיווך רב ברצף פעולות",
    "תלותי וזקוק לעזרה מלאה"
  ]
};

const EditChildDialog = ({ child, onSuccess, trigger }: EditChildDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    age: '',
    diagnosis: '',
    background: '',
    sensory: '',
    motorGross: '',
    motorFine: '',
    social: '',
    cognitive: '',
    adl: '',
    strengths: '',
    goals: ''
  });

  useEffect(() => {
    if (open) {
      setFormData({
        name: child.name,
        age: child.age.toString(),
        diagnosis: child.diagnosis || '',
        background: child.background || '',
        sensory: '',
        motorGross: '',
        motorFine: '',
        social: '',
        cognitive: '',
        adl: '',
        strengths: '',
        goals: ''
      });
    }
  }, [open, child]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const fullBackground = `
${formData.background}

### ניתוח תחומי תפקוד:
- **ויסות חושי:** ${formData.sensory || 'לא נבחר'}
- **מוטוריקה גסה:** ${formData.motorGross || 'לא נבחר'}
- **מוטוריקה עדינה:** ${formData.motorFine || 'לא נבחר'}
- **תפקוד חברתי-רגשי:** ${formData.social || 'לא נבחר'}
- **תפקוד קוגניטיבי:** ${formData.cognitive || 'לא נבחר'}
- **תפקודי יום-יום (ADL):** ${formData.adl || 'לא נבחר'}

**חוזקות ומשאבים:**
${formData.strengths}

**מטרות טיפוליות:**
${formData.goals}
    `.trim();

    const { error } = await supabase
      .from('children')
      .update({ 
        name: formData.name, 
        age: parseInt(formData.age),
        diagnosis: formData.diagnosis,
        background: fullBackground
      })
      .eq('id', child.id);

    if (error) {
      showError("שגיאה בעדכון פרטי המטופל");
    } else {
      showSuccess("פרופיל המטופל עודכן בהצלחה! המערכת מוכנה להפקת תל\"א.");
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
      <DialogContent className="sm:max-w-[700px] w-[95vw] max-h-[90vh] overflow-y-auto p-0" dir="rtl">
        <div className="p-4 md:p-6 space-y-6">
          <DialogHeader>
            <DialogTitle className="text-xl md:text-2xl font-bold text-right flex items-center gap-2">
              <UserCog className="text-primary w-5 h-5 md:w-6 md:h-6" />
              פרופיל מטופל מורחב להפקת תל"א
            </DialogTitle>
            <DialogDescription className="text-slate-500 text-right text-sm">
              בחר את התשובות המתאימות ביותר לכל תחום. המערכת תשתמש במידע זה לבניית תוכנית הטיפול.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-name">שם מלא</Label>
                <Input 
                  id="edit-name" 
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  className="h-11 rounded-xl bg-slate-50"
                  required 
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-age">גיל</Label>
                <Input 
                  id="edit-age" 
                  type="number"
                  value={formData.age}
                  onChange={(e) => setFormData({...formData, age: e.target.value})}
                  className="h-11 rounded-xl bg-slate-50"
                  required 
                />
              </div>
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="edit-diagnosis" className="flex items-center gap-2">
                <Info className="w-4 h-4 text-blue-500" />
                אבחנה רפואית / פורמלית
              </Label>
              <Input 
                id="edit-diagnosis" 
                placeholder="לדוגמה: ASD, ADHD, עיכוב התפתחותי..."
                value={formData.diagnosis}
                onChange={(e) => setFormData({...formData, diagnosis: e.target.value})}
                className="h-11 rounded-xl bg-slate-50"
              />
            </div>

            <div className="space-y-4 border-t pt-4">
              <h3 className="font-bold text-slate-900">תחומי תפקוד (בחר תשובה מוכנה)</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-xs">
                    <Activity className="w-3 h-3 text-orange-500" />
                    ויסות חושי
                  </Label>
                  <Select value={formData.sensory} onValueChange={(v) => setFormData({...formData, sensory: v})}>
                    <SelectTrigger className="h-10 bg-slate-50 rounded-xl text-right flex-row-reverse">
                      <SelectValue placeholder="בחר מצב..." />
                    </SelectTrigger>
                    <SelectContent dir="rtl">
                      {functionalOptions.sensory.map(opt => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-xs">
                    <HandMetal className="w-3 h-3 text-blue-500" />
                    מוטוריקה גסה
                  </Label>
                  <Select value={formData.motorGross} onValueChange={(v) => setFormData({...formData, motorGross: v})}>
                    <SelectTrigger className="h-10 bg-slate-50 rounded-xl text-right flex-row-reverse">
                      <SelectValue placeholder="בחר מצב..." />
                    </SelectTrigger>
                    <SelectContent dir="rtl">
                      {functionalOptions.motorGross.map(opt => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-xs">
                    <HandMetal className="w-3 h-3 text-cyan-500" />
                    מוטוריקה עדינה
                  </Label>
                  <Select value={formData.motorFine} onValueChange={(v) => setFormData({...formData, motorFine: v})}>
                    <SelectTrigger className="h-10 bg-slate-50 rounded-xl text-right flex-row-reverse">
                      <SelectValue placeholder="בחר מצב..." />
                    </SelectTrigger>
                    <SelectContent dir="rtl">
                      {functionalOptions.motorFine.map(opt => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-xs">
                    <Users2 className="w-3 h-3 text-green-500" />
                    חברתי-רגשי
                  </Label>
                  <Select value={formData.social} onValueChange={(v) => setFormData({...formData, social: v})}>
                    <SelectTrigger className="h-10 bg-slate-50 rounded-xl text-right flex-row-reverse">
                      <SelectValue placeholder="בחר מצב..." />
                    </SelectTrigger>
                    <SelectContent dir="rtl">
                      {functionalOptions.social.map(opt => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-xs">
                    <Brain className="w-3 h-3 text-purple-500" />
                    קוגניטיבי
                  </Label>
                  <Select value={formData.cognitive} onValueChange={(v) => setFormData({...formData, cognitive: v})}>
                    <SelectTrigger className="h-10 bg-slate-50 rounded-xl text-right flex-row-reverse">
                      <SelectValue placeholder="בחר מצב..." />
                    </SelectTrigger>
                    <SelectContent dir="rtl">
                      {functionalOptions.cognitive.map(opt => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-xs">
                    <CheckCircle2 className="w-3 h-3 text-slate-500" />
                    עצמאות (ADL)
                  </Label>
                  <Select value={formData.adl} onValueChange={(v) => setFormData({...formData, adl: v})}>
                    <SelectTrigger className="h-10 bg-slate-50 rounded-xl text-right flex-row-reverse">
                      <SelectValue placeholder="בחר מצב..." />
                    </SelectTrigger>
                    <SelectContent dir="rtl">
                      {functionalOptions.adl.map(opt => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <div className="space-y-4 border-t pt-4">
              <div className="space-y-2">
                <Label htmlFor="edit-strengths" className="flex items-center gap-2 font-bold text-green-700">
                  <Star className="w-4 h-4" />
                  חוזקות ומשאבים
                </Label>
                <Textarea 
                  id="edit-strengths" 
                  placeholder="מה הילד אוהב? במה הוא טוב?"
                  value={formData.strengths}
                  onChange={(e) => setFormData({...formData, strengths: e.target.value})}
                  className="min-h-[60px] rounded-xl bg-green-50/30 border-green-100 focus:bg-white"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-goals" className="flex items-center gap-2 font-bold text-primary">
                  <Target className="w-4 h-4" />
                  מטרות טיפוליות
                </Label>
                <Textarea 
                  id="edit-goals" 
                  placeholder="מהן המטרות העיקריות לתקופה הקרובה?"
                  value={formData.goals}
                  onChange={(e) => setFormData({...formData, goals: e.target.value})}
                  className="min-h-[60px] rounded-xl bg-primary/5 border-primary/10 focus:bg-white"
                />
              </div>
            </div>

            <div className="space-y-3 border-t pt-4">
              <Label className="flex items-center gap-2 font-bold text-slate-700">
                <FileUp className="w-4 h-4" />
                מסמכים (אופציונלי)
              </Label>
              <div className="border-2 border-dashed border-slate-200 rounded-2xl p-4 text-center hover:bg-slate-50 transition-colors cursor-pointer group">
                <input type="file" className="hidden" id="file-upload" multiple />
                <label htmlFor="file-upload" className="cursor-pointer">
                  <FileText className="w-6 h-6 text-slate-300 mx-auto mb-1 group-hover:text-primary transition-colors" />
                  <p className="text-xs text-slate-500">העלאת אבחונים או דוחות קודמים</p>
                </label>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-4 sticky bottom-0 bg-white pb-2">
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