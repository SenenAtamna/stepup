"use client";

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { UserCog, Save } from 'lucide-react';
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
    background: ''
  });

  useEffect(() => {
    if (open) {
      setFormData({
        name: child.name,
        age: child.age.toString(),
        diagnosis: child.diagnosis || '',
        background: child.background || ''
      });
    }
  }, [open, child]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const { error } = await supabase
      .from('children')
      .update({ 
        name: formData.name, 
        age: parseInt(formData.age),
        diagnosis: formData.diagnosis,
        background: formData.background
      })
      .eq('id', child.id);

    if (error) {
      showError("שגיאה בעדכון פרטי המטופל");
    } else {
      showSuccess("פרטי המטופל עודכנו בהצלחה");
      setOpen(false);
      onSuccess();
    }
    setLoading(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline" size="sm" className="gap-2">
            <UserCog className="w-4 h-4" />
            עריכת פרופיל
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold text-right flex items-center gap-2">
            <UserCog className="text-primary" />
            עריכת פרופיל מטופל
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="edit-name">שם מלא</Label>
              <Input 
                id="edit-name" 
                value={formData.name}
                onChange={(e) => setFormData({...formData, name: e.target.value})}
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
                required 
              />
            </div>
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="edit-diagnosis">אבחנה</Label>
            <Input 
              id="edit-diagnosis" 
              placeholder="לדוגמה: ASD, ADHD, עיכוב התפתחותי..."
              value={formData.diagnosis}
              onChange={(e) => setFormData({...formData, diagnosis: e.target.value})}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-background">רקע ומידע נוסף</Label>
            <Textarea 
              id="edit-background" 
              placeholder="פרט על הרקע הרפואי, המשפחתי והלימודי של הילד..."
              value={formData.background}
              onChange={(e) => setFormData({...formData, background: e.target.value})}
              className="min-h-[120px]"
            />
          </div>

          <div className="flex gap-3 pt-2">
            <Button type="submit" className="flex-1 h-11 gap-2" disabled={loading}>
              <Save className="w-4 h-4" />
              {loading ? "שומר..." : "שמור שינויים"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} className="h-11">
              ביטול
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default EditChildDialog;