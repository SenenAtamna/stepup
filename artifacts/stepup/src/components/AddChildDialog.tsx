"use client";

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { UserPlus, AlertCircle, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { invokeApi } from '@/lib/apiClient';
import { showSuccess, showError } from '@/utils/toast';
import { DEFAULT_FREE_CHILD_LIMIT } from '@/lib/admin-catalog';
import { getFreeChildLimitMessage } from '@workspace/stepup-catalog';
import { EDUCATIONAL_SETTINGS, isEducationalSettingType } from "@workspace/stepup-catalog/educational-settings";

function currentSchoolYear() {
  const now = new Date();
  const start = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}-${start + 1}`;
}

interface AddChildDialogProps {
  onSuccess: (childId: string) => void | Promise<void>;
  disabled?: boolean;
  trigger?: React.ReactNode;
  navigateOnSuccess?: boolean;
}

const AddChildDialog = ({
  onSuccess,
  disabled,
  trigger,
  navigateOnSuccess = true,
}: AddChildDialogProps) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    age: '',
    gender: 'זכר',
    educationalSettingType: '',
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
      const { data, error } = await invokeApi("children", {
        name: formData.name.trim(),
        age: ageNum,
        gender: formData.gender,
        educationalSettingType: isEducationalSettingType(formData.educationalSettingType)
          ? formData.educationalSettingType
          : null,
        educationalSettingSchoolYear: currentSchoolYear(),
      });

      if (error || data?.error) {
        showError(data?.error || error?.message || "שגיאה בשמירת המטופל");
        return;
      }

      const childId = data?.child?.id;
      if (!childId) {
        showError("המטופל נשמר אך לא ניתן לפתוח את הכרטיס שלו");
        return;
      }
      showSuccess("המטופל נוסף בהצלחה");
      setOpen(false);
      setFormData({ name: '', age: '', gender: 'זכר', educationalSettingType: '' });
      await onSuccess(childId);
      if (navigateOnSuccess) {
        navigate(`/child/${childId}`);
      }
    } catch (err) {
      showError("חלה שגיאה בלתי צפויה");
    } finally {
      setLoading(false);
    }
  };

  const dialogTrigger = trigger ?? (
    <Button
      className="w-full gap-2 h-10 rounded-xl px-4 text-sm shadow-lg shadow-primary/20 sm:w-auto md:h-12 md:px-6 md:text-base"
      disabled={disabled}
      onClick={(e) => {
        if (disabled) {
          e.preventDefault();
          showError(getFreeChildLimitMessage(DEFAULT_FREE_CHILD_LIMIT));
        }
      }}
    >
      <UserPlus className="w-4 h-4 md:w-5 md:h-5" />
      הוספת מטופל חדש
    </Button>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{dialogTrigger}</DialogTrigger>
      <DialogContent
        className="max-h-[85dvh] w-[95vw] overflow-y-auto sm:max-w-[425px]"
        dir="rtl"
        data-testid="dialog-add-child"
      >
        <DialogHeader>
          <DialogTitle className="break-words pe-12 text-2xl font-bold text-right">פתיחת תיק מטופל</DialogTitle>
          <DialogDescription className="text-right">
            מספיקים שם או כינוי בדוי וגיל כדי להתחיל. אין צורך להזין שם מלא.
          </DialogDescription>
        </DialogHeader>
        
        {disabled && (
          <div className="bg-red-50 border border-red-100 p-3 rounded-lg flex items-center gap-2 text-red-700 text-sm mb-4">
            <AlertCircle className="w-4 h-4" />
             {getFreeChildLimitMessage(DEFAULT_FREE_CHILD_LIMIT)}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 md:space-y-6 pt-4">
          <div className="space-y-3 md:space-y-4">
             <div className="space-y-2">
               <Label htmlFor="name" className="text-sm md:text-base">שם המטופל</Label>
               <p className="text-xs text-slate-500">
                 אפשר להשתמש בשם בדוי או בראשי תיבות במקום שם מלא.
               </p>
              <Input
                id="name"
                 placeholder="הזן שם או שם בדוי"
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
            <div className="space-y-2">
              <Label htmlFor="child-educational-setting" className="text-sm md:text-base">
                מסגרת חינוכית לשנת הלימודים {currentSchoolYear()} (רשות)
              </Label>
              <Select
                value={formData.educationalSettingType || "unspecified"}
                onValueChange={(value) => setFormData({ ...formData, educationalSettingType: value === "unspecified" ? "" : value })}
                disabled={disabled || loading}
              >
                <SelectTrigger id="child-educational-setting" className="h-10 md:h-11 text-right flex-row-reverse text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent dir="rtl">
                  <SelectItem value="unspecified">אחר / לא צוין</SelectItem>
                  {EDUCATIONAL_SETTINGS.map((setting) => (
                    <SelectItem key={setting.id} value={setting.id}>{setting.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-slate-500">
                בחירת אחר / לא צוין לא מפעילה תוכנית אוטומטית. אפשר להוסיף מסגרת גם לשנים אחרות מתוך התיק.
              </p>
            </div>
            <p className="text-xs text-slate-500">
              מטופל/ת שנוספ/ה כאן נשמר/ת במסלול הפרטי שלך. מטופלים ארגוניים מנוהלים רק מתוך מרחב הארגון.
            </p>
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
