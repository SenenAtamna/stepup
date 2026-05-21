"use client";

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { UserPlus } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';

interface AddChildDialogProps {
  onSuccess: () => void;
}

const AddChildDialog = ({ onSuccess }: AddChildDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    age: '',
    diagnosis: '',
    background: ''
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
          therapist_id: user.id 
        }
      ]);

    if (error) {
      showError("שגיאה בהוספת מטופל");
    } else {
      showSuccess("המטופל נוסף בהצלחה");
      setOpen(false);
      setFormData({ name: '', age: '', diagnosis: '', background: '' });
      onSuccess();
    }
    setLoading(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2 h-12 px-6 rounded-xl shadow-lg shadow-primary/20">
          <UserPlus className="w-5 h-5" />
          הוספת מטופל חדש
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold text-right">הוספת מטופל חדש</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          <div className="space-y-2">
            <Label htmlFor="name">שם מלא</Label>
            <Input 
              id="name" 
              value={formData.name}
              onChange={(e) => setFormData({...formData, name: e.target.value})}
              required 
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
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="diagnosis">אבחנה</Label>
            <Input 
              id="diagnosis" 
              placeholder="לדוגמה: ASD, ADHD, עיכוב התפתחותי..."
              value={formData.diagnosis}
              onChange={(e) => setFormData({...formData, diagnosis: e.target.value})}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="background">רקע רפואי / סיבת הפנייה</Label>
            <Textarea 
              id="background" 
              placeholder="פרט בקצרה על המטופל..."
              value={formData.background}
              onChange={(e) => setFormData({...formData, background: e.target.value})}
              className="min-h-[100px]"
            />
          </div>
          <Button type="submit" className="w-full h-11" disabled={loading}>
            {loading ? "שומר..." : "שמור מטופל"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default AddChildDialog;