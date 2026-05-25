"use client";

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { UserCog, Save, Star, AlertCircle, Target, Info } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';
import { Child } from '@/lib/models';

interface EditChildDialogProps {
  child: Child;
  onSuccess: () => void;
  trigger?: React.ReactNode;
}

const EditChildDialog = ({ child, onSuccess, trigger }: EditChildDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    age: '',
    diagnosis: '',
    background: '',
    strengths: '',
    difficulties: '',
    goals: ''
  });

  useEffect(() => {
    if (open) {
      // ניסיון לחלץ מידע מובנה מהרקע הקיים אם הוא בפורמט ששמרנו בעבר
      const bg = child.background || '';
      setFormData({
        name: child.name,
        age: child.age.toString(),
        diagnosis: child.diagnosis || '',
        background: bg,
        strengths: '', // שדות אלו יאוכלסו אם נחליט לשמור אותם בנפרד בעתיד
        difficulties: '',
        goals: ''
      });
    }
  }, [open, child]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    // בניית טקסט רקע מורחב עבור ה-AI
    const fullBackground = `
${formData.background}

**חוזקות ומשאבים:**
${formData.strengths}

**קשיים ואתגרים:**
${formData.difficulties}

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
      showSuccess("פרופיל המטופל עודכן בהצלחה! ה-AI מוכן לניתוח.");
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
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto p-0" dir="rtl">
        <div className="p-6 space-y-6">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold text-right flex items-center gap-2">
              <UserCog className="text-primary" />
              פרופיל מטופל מורחב
            </DialogTitle>
            <p className="text-slate-500 text-right text-sm">
              מילוי פרטים אלו יאפשר ל-AI להפיק תוכנית טיפול (תל"א) מדויקת ומקצועית.
            </p>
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
              <div className="space-y-2">
                <Label htmlFor="edit-strengths" className="flex items-center gap-2 font-bold text-green-700">
                  <Star className="w-4 h-4" />
                  חוזקות ומשאבים
                </Label>
                <Textarea 
                  id="edit-strengths" 
                  placeholder="מה הילד אוהב? במה הוא טוב? מה מניע אותו?"
                  value={formData.strengths}
                  onChange={(e) => setFormData({...formData, strengths: e.target.value})}
                  className="min-h-[80px] rounded-xl bg-green-50/30 border-green-100 focus:bg-white"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-difficulties" className="flex items-center gap-2 font-bold text-amber-700">
                  <AlertCircle className="w-4 h-4" />
                  קשיים ואתגרים מרכזיים
                </Label>
                <Textarea 
                  id="edit-difficulties" 
                  placeholder="באילו תחומים הילד מתקשה? (מוטוריקה, ויסות, חברתי...)"
                  value={formData.difficulties}
                  onChange={(e) => setFormData({...formData, difficulties: e.target.value})}
                  className="min-h-[80px] rounded-xl bg-amber-50/30 border-amber-100 focus:bg-white"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-goals" className="flex items-center gap-2 font-bold text-primary">
                  <Target className="w-4 h-4" />
                  מטרות טיפוליות עיקריות
                </Label>
                <Textarea 
                  id="edit-goals" 
                  placeholder="מהן המטרות שתרצה להשיג בתקופה הקרובה?"
                  value={formData.goals}
                  onChange={(e) => setFormData({...formData, goals: e.target.value})}
                  className="min-h-[80px] rounded-xl bg-primary/5 border-primary/10 focus:bg-white"
                />
              </div>
            </div>

            <div className="flex gap-3 pt-4 sticky bottom-0 bg-white pb-2">
              <Button type="submit" className="flex-1 h-12 text-lg shadow-lg shadow-primary/20 rounded-2xl" disabled={loading}>
                <Save className="w-5 h-5 ml-2" />
                {loading ? "שומר..." : "שמור פרופיל לניתוח AI"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} className="h-12 rounded-2xl">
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