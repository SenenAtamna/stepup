"use client";

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { UserPlus, Banknote, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';

interface AddChildDialogProps {
  onSuccess: () => void;
  disabled?: boolean;
}

const AddChildDialog = ({ onSuccess, disabled }: AddChildDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    age: '',
    diagnosis: '',
    background: '',
    expenses: '0'
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    
    setLoading(true);

    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) {
      showError("עליך להיות מחובר");
      return;
    }

    const { error } = await supabase
      .from('children')
      .insert([
        { 
          name: formData.name, 
          age: parseInt(formData.age), 
          diagnosis: formData.diagnosis,
          background: formData.background,
          expenses: parseFloat(formData.expenses),
          therapist_id: user.id 
        }
      ]);

    if (error) {
      showError("שגיאה בהוספת מטופל");
    } else {
      showSuccess("המטופל נוסף בהצלחה");
      setOpen(false);
      setFormData({ name: '', age: '', diagnosis: '', background: '', expenses: '0' });
      onSuccess();
    }
    setLoading(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button 
          className="gap-2 h-12 px-6 rounded-xl shadow-lg shadow-primary/20"
          disabled={disabled}
          onClick={(e) => {
            if (disabled) {
              e.preventDefault();
              showError("הגעת למכסת המטופלים המקסימלית (10). שדרג את המנוי להוספת מטופלים נוספים.");
            }
          }}
        >
          <UserPlus className="w-5 h-5" />
          הוספת מטופל חדש
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold text-right">הוספת מטופל חדש</DialogTitle>
        </DialogHeader>
        
        {disabled && (
          <div className="bg-red-50 border border-red-100 p-3 rounded-lg flex items-center gap-2 text-red-700 text-sm mb-4">
            <AlertCircle className="w-4 h-4" />
            הגעת למכסה המקסימלית של 10 מטופלים.
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="name">שם מלא</Label>
              <Input 
                id="name" 
                value={formData.name}
                onChange={(e) => setFormData({...formData, name: e.target.value})}
                required 
                disabled={disabled}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="age">גיל</Label>
              <Input 
                id="age" 
                type="number" 
                value={formData.age}
                onChange={(e) => setFormData({...formData, age: e.target.value})}
                required 
                disabled={disabled}
              />
            </div>
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="diagnosis">אבחנה</Label>
            <Input 
              id="diagnosis" 
              placeholder="לדוגמה: ASD, ADHD..."
              value={formData.diagnosis}
              onChange={(e) => setFormData({...formData, diagnosis: e.target.value})}
              disabled={disabled}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="expenses">הוצאות נלוות (ש"ח)</Label>
            <div className="relative">
              <Banknote className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
              <Input 
                id="expenses" 
                type="number"
                className="pr-10"
                value={formData.expenses}
                onChange={(e) => setFormData({...formData, expenses: e.target.value})}
                disabled={disabled}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="background">רקע רפואי / סיבת הפנייה</Label>
            <Textarea 
              id="background" 
              placeholder="פרט בקצרה על המטופל..."
              value={formData.background}
              onChange={(e) => setFormData({...formData, background: e.target.value})}
              className="min-h-[80px]"
              disabled={disabled}
            />
          </div>
          <Button type="submit" className="w-full h-11" disabled={loading || disabled}>
            {loading ? "שומר..." : "שמור מטופל"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default AddChildDialog;