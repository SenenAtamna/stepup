"use client";

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Plus, ClipboardList, Sparkles } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';

interface NewSessionDialogProps {
  childId: string;
  childName: string;
  onSuccess: () => void;
  trigger?: React.ReactNode;
}

const questions = [
  { id: 'goal', label: 'מה הייתה מטרת המפגש?', placeholder: 'לדוגמה: שיפור מוטוריקה עדינה, ויסות חושי...' },
  { id: 'activities', label: 'אילו פעילויות בוצעו?', placeholder: 'פרט את התרגילים או המשחקים שנעשו...' },
  { id: 'cooperation', label: 'איך היה שיתוף הפעולה של הילד?', placeholder: 'רמת ריכוז, מוטיבציה, תגובה למשימות...' },
  { id: 'challenges', label: 'אילו קשיים או הצלחות מיוחדות עלו?', placeholder: 'מה עבד טוב ומה פחות?' },
  { id: 'summary', label: 'דגשים למפגש הבא', placeholder: 'מה כדאי לחזק או לשנות בפעם הבאה?' }
];

const NewSessionDialog = ({ childId, childName, onSuccess, trigger }: NewSessionDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({
    goal: '',
    activities: '',
    cooperation: '',
    challenges: '',
    summary: ''
  });

  const handleAnswerChange = (id: string, value: string) => {
    setAnswers(prev => ({ ...prev, [id]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // בדיקה שלפחות שאלה אחת נענתה
    const hasContent = Object.values(answers).some(val => val.trim().length > 0);
    if (!hasContent) {
      showError("אנא מלא לפחות חלק מהשדות");
      return;
    }
    
    setLoading(true);

    // בניית מחרוזת אחת מסודרת מהתשובות (זה מה שיישלח ל-AI בעתיד)
    const formattedObservations = questions
      .map(q => `**${q.label}**\n${answers[q.id] || 'לא צוין'}`)
      .join('\n\n');

    const { error } = await supabase
      .from('sessions')
      .insert([
        { 
          child_id: childId, 
          observations: formattedObservations,
          date: new Date().toISOString()
        }
      ]);

    if (error) {
      showError("שגיאה בשמירת המפגש");
    } else {
      showSuccess("המפגש תועד בהצלחה");
      setOpen(false);
      setAnswers({ goal: '', activities: '', cooperation: '', challenges: '', summary: '' });
      onSuccess();
    }
    setLoading(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button className="gap-2">
            <Plus className="w-4 h-4" />
            מפגש חדש
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold text-right flex items-center gap-2">
            <ClipboardList className="text-primary" />
            תיעוד מפגש: {childName}
          </DialogTitle>
          <p className="text-slate-500 text-right text-sm flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-amber-500" />
            התשובות שלך ישמשו את ה-AI להפקת דוחות חכמים
          </p>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="space-y-6 pt-4">
          {questions.map((q) => (
            <div key={q.id} className="space-y-2">
              <Label htmlFor={q.id} className="font-bold text-slate-700">{q.label}</Label>
              <Textarea 
                id={q.id} 
                placeholder={q.placeholder}
                value={answers[q.id]}
                onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                className="min-h-[80px] text-right bg-slate-50 border-slate-200 focus:bg-white transition-colors"
              />
            </div>
          ))}
          
          <div className="flex gap-3 pt-4 sticky bottom-0 bg-white pb-2">
            <Button type="submit" className="flex-1 h-12 text-lg shadow-lg shadow-primary/20" disabled={loading}>
              {loading ? "שומר..." : "שמור תיעוד מפגש"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} className="h-12">
              ביטול
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default NewSessionDialog;