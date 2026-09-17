"use client";

import React, { useEffect, useState } from 'react';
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

interface AddChildDialogProps {
  onSuccess: () => void;
  disabled?: boolean;
  organizationId?: string;
  organizations?: Array<{ id: string; name: string }>;
  canManageOrganization?: boolean;
}

const AddChildDialog = ({
  onSuccess,
  disabled,
  organizationId,
  organizations = [],
  canManageOrganization = false,
}: AddChildDialogProps) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    age: '',
    gender: 'זכר',
    organizationId: canManageOrganization ? organizationId || '' : '',
  });

  useEffect(() => {
    setFormData((current) => ({
      ...current,
      organizationId: canManageOrganization ? organizationId || '' : '',
    }));
  }, [canManageOrganization, organizationId]);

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
        organization_id: canManageOrganization ? formData.organizationId || null : null,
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
      setFormData({
        name: '',
        age: '',
        gender: 'זכר',
        organizationId: canManageOrganization ? organizationId || '' : '',
      });
      onSuccess();
      navigate(`/child/${childId}`);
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
          className="w-full gap-2 h-10 rounded-xl px-4 text-sm shadow-lg shadow-primary/20 sm:w-auto md:h-12 md:px-6 md:text-base"
          disabled={disabled}
          onClick={(e) => {
            if (disabled) {
              e.preventDefault();
               showError(`החשבון החינמי מוגבל לעד ${DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים.`);
            }
          }}
        >
          <UserPlus className="w-4 h-4 md:w-5 md:h-5" />
          הוספת מטופל חדש
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px] w-[95vw]" dir="rtl">
        <DialogHeader>
          <DialogTitle className="break-words pr-8 text-2xl font-bold text-right">הוספת מטופל חדש</DialogTitle>
          <DialogDescription className="text-right">
            מלא את פרטי המטופל כדי להוסיף אותו למערכת המעקב.
          </DialogDescription>
        </DialogHeader>
        
        {disabled && (
          <div className="bg-red-50 border border-red-100 p-3 rounded-lg flex items-center gap-2 text-red-700 text-sm mb-4">
            <AlertCircle className="w-4 h-4" />
             החשבון החינמי מוגבל לעד {DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים.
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
            {canManageOrganization ? (
              <div className="space-y-2">
                <Label className="text-sm md:text-base">מסגרת טיפול</Label>
                <Select
                  value={formData.organizationId || "private"}
                  onValueChange={(value) =>
                    setFormData({
                      ...formData,
                      organizationId: value === "private" ? "" : value,
                    })
                  }
                  disabled={disabled || loading}
                >
                  <SelectTrigger className="h-10 md:h-11 text-right flex-row-reverse text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent dir="rtl">
                    <SelectItem value="private" className="text-sm">עבודה פרטית</SelectItem>
                    {organizations.length > 0
                      ? organizations.map((organization) => (
                          <SelectItem key={organization.id} value={organization.id} className="text-sm">
                            {organization.name}
                          </SelectItem>
                        ))
                      : organizationId ? (
                          <SelectItem value={organizationId} className="text-sm">
                            בית הספר / הקליניקה המחוברים
                          </SelectItem>
                        ) : null}
                  </SelectContent>
                </Select>
                <p className="text-xs text-slate-500">
                  רק מנהל/ת הארגון יכול/ה ליצור מטופל/ת במסגרת הארגון.
                </p>
              </div>
            ) : null}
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