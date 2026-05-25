"use client";

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Settings, User, CreditCard, Save } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';
import { Therapist } from '@/lib/models';

interface ProfileSettingsDialogProps {
  therapist: Therapist | null;
  onSuccess: () => void;
}

const ProfileSettingsDialog = ({ therapist, onSuccess }: ProfileSettingsDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    idNumber: ''
  });

  useEffect(() => {
    if (therapist) {
      setFormData({
        name: therapist.name,
        idNumber: therapist.idNumber
      });
    }
  }, [therapist, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const { error } = await supabase
      .from('profiles')
      .upsert({ 
        id: therapist?.id,
        full_name: formData.name,
        id_number: formData.idNumber,
        updated_at: new Date().toISOString()
      });

    if (error) {
      showError("שגיאה בעדכון הפרופיל");
    } else {
      showSuccess("הפרופיל עודכן בהצלחה");
      setOpen(false);
      onSuccess();
    }
    setLoading(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" className="w-full justify-start gap-3 text-slate-600 hover:text-primary hover:bg-primary/5">
          <Settings className="w-5 h-5" />
          הגדרות פרופיל
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold text-right flex items-center gap-2">
            <Settings className="text-primary" />
            הגדרות פרופיל מטפל
          </DialogTitle>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="space-y-6 pt-4">
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="profile-name">שם מלא</Label>
              <div className="relative">
                <User className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                <Input 
                  id="profile-name" 
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  className="pr-10"
                  required 
                />
              </div>
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="profile-id">מספר זהות / רישיון</Label>
              <div className="relative">
                <CreditCard className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                <Input 
                  id="profile-id" 
                  value={formData.idNumber}
                  onChange={(e) => setFormData({...formData, idNumber: e.target.value})}
                  className="pr-10"
                  required 
                />
              </div>
            </div>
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

export default ProfileSettingsDialog;