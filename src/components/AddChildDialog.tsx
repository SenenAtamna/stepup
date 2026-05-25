"use client";

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UserPlus, AlertCircle } from 'lucide-react';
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
    age: ''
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
          therapist_id: user.id 
        }
      ]);

    if (error) {
      showError("שגיאה בהוספת מטופל");
    } else {
      showSuccess("המטופל נוסף בהצלחה");
      setOpen(false);
      setFormData({ name: '', age: '' });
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
              showError("הגעת למכסת המטופלים לניסיון (2). שדרג את המנוי להוספת מטופלים נוספים.");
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
          <DialogDescription className="text-right">
            מלא את פרטי המטופל כדי להוסיף אותו למערכת המעקב.
          </DialogDescription>
        </DialogHeader>
        
        {disabled && (
          <div className="bg-red-50 border border-red-100 p-3 rounded-lg flex items-center gap-2 text-red-700 text-sm mb-4">
            <AlertCircle className="w-4 h-4" />
            הגעת למכסת הניסיון של 2 מטופלים.
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6 pt-4">
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">שם מלא</Label>
              <Input 
                id="name" 
                placeholder="הזן שם מלא"
                value={formData.name}
                onChange={(e) => setFormData({...formData, name: e.target.value})}
                required 
                disabled={disabled}
                className="h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="age">גיל</Label>
              <Input 
                id="age" 
                type="number" 
                placeholder="הזן גיל"
                value={formData.age}
                onChange={(e) => setFormData({...formData, age: e.target.value})}
                required 
                disabled={disabled}
                className="h-11"
              />
            </div>
          </div>
          
          <Button type="submit" className="w-full h-12 text-lg" disabled={loading || disabled}>
            {loading ? "שומר..." : "שמור מטופל"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default AddChildDialog;