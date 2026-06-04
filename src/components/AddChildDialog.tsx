"use client";

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { UserPlus, AlertCircle, Loader2 } from 'lucide-react';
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
    gender: 'זכר'
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    
    // בדיקת תקינות בסיסית
    const ageNum = parseInt(formData.age);
    if (isNaN(ageNum) || ageNum <= 0) {
      showError("נא להזין גיל תקין");
      return;
    }

    setLoading(true);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      
      if (!user) {
        showError("עליך להיות מחובר למערכת");
        return;
      }

      const { data: insertedChild, error } = await supabase
        .from('children')
        .insert([
          {
            name: formData.name.trim(),
            age: ageNum,
            gender: formData.gender,
            therapist_id: user.id
          }
        ])
        .select()
        .single();

      if (error) {
        console.error("Insert error:", error);
        if (error.message.includes("column \"gender\" does not exist")) {
          showError("מסד הנתונים לא מעודכן. נא להריץ את קוד ה-SQL שמופיע בדף הבית.");
        } else {
          showError(`שגיאה בשמירה: ${error.message}`);
        }
      } else {
        showSuccess("המטופל נוסף בהצלחה");
        setOpen(false);
        setFormData({ name: '', age: '', gender: 'זכר' });
        onSuccess();

        // Trigger initial AI analysis in background
        if (insertedChild?.id) {
          try {
            const { data: sessionData } = await supabase.auth.getSession();
            if (sessionData.session) {
              showSuccess("המטופל נוסף. הניתוח החכם מתבצע ברקע...");
              fetch(
                "https://mdyoupycutjoxxcvyvnd.supabase.co/functions/v1/generate-smart-content",
                {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${sessionData.session.access_token}`,
                  },
                  body: JSON.stringify({
                    type: "initial_iep",
                    childId: insertedChild.id,
                  }),
                }
              ).catch((e) => console.log("Background AI call:", e));
            }
          } catch {
            // Silently fail - AI is best-effort
          }
        }
      }
    } catch (err) {
      showError("חלה שגיאה בלתי צפויה");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          className="gap-2 h-10 md:h-12 px-4 md:px-6 rounded-xl shadow-lg shadow-primary/20 text-sm md:text-base"
          disabled={disabled}
          onClick={(e) => {
            if (disabled) {
              e.preventDefault();
              showError("הגעת למכסת המטופלים לחבילה שלך. שדרג את המנוי להוספת מטופלים נוספים.");
            }
          }}
        >
          <UserPlus className="w-4 h-4 md:w-5 md:h-5" />
          הוספת מטופל חדש
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px] w-[95vw]" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold text-right">הוספת מטופל חדש</DialogTitle>
          <DialogDescription className="text-right">
            מלא את פרטי המטופל כדי להוסיף אותו למערכת המעקב.
          </DialogDescription>
        </DialogHeader>
        
        {disabled && (
          <div className="bg-red-50 border border-red-100 p-3 rounded-lg flex items-center gap-2 text-red-700 text-sm mb-4">
            <AlertCircle className="w-4 h-4" />
            הגעת למכסת המטופלים המותרת.
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 md:space-y-6 pt-4">
          <div className="space-y-3 md:space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name" className="text-sm md:text-base">שם מלא</Label>
              <Input
                id="name"
                placeholder="הזן שם מלא"
                value={formData.name}
                onChange={(e) => setFormData({...formData, name: e.target.value})}
                required
                disabled={disabled || loading}
                className="h-10 md:h-11 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 md:gap-4">
              <div className="space-y-2">
                <Label htmlFor="age" className="text-sm md:text-base">גיל</Label>
                <Input
                  id="age"
                  type="number"
                  placeholder="הזן גיל"
                  value={formData.age}
                  onChange={(e) => setFormData({...formData, age: e.target.value})}
                  required
                  disabled={disabled || loading}
                  className="h-10 md:h-11 text-sm"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-sm md:text-base">מגדר</Label>
                <Select
                  value={formData.gender}
                  onValueChange={(v) => setFormData({...formData, gender: v})}
                  disabled={disabled || loading}
                >
                  <SelectTrigger className="h-10 md:h-11 text-right flex-row-reverse text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent dir="rtl">
                    <SelectItem value="זכר" className="text-sm">זכר</SelectItem>
                    <SelectItem value="נקבה" className="text-sm">נקבה</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          
          <Button type="submit" className="w-full h-11 md:h-12 text-base md:text-lg" disabled={loading || disabled}>
            {loading ? <Loader2 className="w-4 h-4 md:w-5 md:h-5 animate-spin ml-2" /> : null}
            {loading ? "שומר..." : "שמור מטופל"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default AddChildDialog;