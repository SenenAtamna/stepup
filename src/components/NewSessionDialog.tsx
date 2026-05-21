"use client";

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Plus, ClipboardList } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';

interface NewSessionDialogProps {
  childId: string;
  childName: string;
  onSuccess: () => void;
  trigger?: React.ReactNode;
}

const NewSessionDialog = ({ childId, childName, onSuccess, trigger }: NewSessionDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [observations, setObservations] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!observations.trim()) return;
    
    setLoading(true);

    const { error } = await supabase
      .from('sessions')
      .insert([
        { 
          child_id: childId, 
          observations: observations,
          date: new Date().toISOString()
        }
      ]);

    if (error) {
      showError("שגיאה בשמירת המפגש");
    } else {
      showSuccess("המפגש תועד בהצלחה");
      setOpen(false);
      setObservations('');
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
      <DialogContent className="sm:max-w-[500px]" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold text-right flex items-center gap-2">
            <ClipboardList className="text-primary" />
            תיעוד מפגש עבור {childName}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          <div className="space-y-2">
            <Label htmlFor="observations">תצפיות ומהלך המפגש</Label>
            <Textarea 
              id="observations" 
              placeholder="מה קרה במפגש? אילו מטרות הושגו? אילו קשיים עלו?"
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              className="min-h-[200px] text-right"
              required
            />
          </div>
          <div className="flex gap-3 pt-2">
            <Button type="submit" className="flex-1 h-11" disabled={loading}>
              {loading ? "שומר..." : "שמור תיעוד מפגש"}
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

export default NewSessionDialog;