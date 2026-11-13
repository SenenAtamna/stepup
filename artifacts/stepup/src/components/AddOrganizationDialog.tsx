import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { showSuccess, showError } from "@/utils/toast";
import { logAuditAction } from "@/lib/audit";
import { invokeApi } from "@/lib/apiClient";
import {
  EDUCATIONAL_SETTINGS,
  type EducationalSettingType,
} from "@workspace/stepup-catalog/educational-settings";

interface AddOrganizationDialogProps {
  onSuccess: () => void;
}

export const AddOrganizationDialog = ({ onSuccess }: AddOrganizationDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState("clinic");
  const [educationalSettingTypes, setEducationalSettingTypes] = useState<EducationalSettingType[]>([]);
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [managerPhone, setManagerPhone] = useState("");
  const [initialPassword, setInitialPassword] = useState("");
  const [initialPasswordConfirmation, setInitialPasswordConfirmation] = useState("");
  const [maxTherapists, setMaxTherapists] = useState("5");
  const [maxChildren, setMaxChildren] = useState("50");

  const resetForm = () => {
    setName("");
    setType("clinic");
    setEducationalSettingTypes([]);
    setAddress("");
    setPhone("");
    setContactName("");
    setContactEmail("");
    setManagerPhone("");
    setInitialPassword("");
    setInitialPasswordConfirmation("");
    setMaxTherapists("5");
    setMaxChildren("50");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (initialPassword.length < 8) {
      showError("הסיסמה הראשונית חייבת להכיל לפחות 8 תווים");
      return;
    }
    if (initialPassword !== initialPasswordConfirmation) {
      showError("הסיסמאות הראשוניות אינן תואמות");
      return;
    }
    if (type === "school" && educationalSettingTypes.length === 0) {
      showError("יש לבחור לפחות מסגרת חינוכית אחת לגן או לבית הספר");
      return;
    }
    setLoading(true);
    try {
      const { data: organization, error } = await supabase.from("organizations").insert({
        name,
        type,
        address,
        phone,
        contact_name: contactName,
        contact_email: contactEmail,
        max_therapists: Number(maxTherapists) || 1,
        max_children: Number(maxChildren) || 10,
         subscription_status: "clinic",
      }).select("id").single();

      if (error) {
        showError(error.message);
      } else if (!organization) {
        showError("הארגון נוצר ללא מזהה. לא ניתן להקים עבורו כניסה.");
      } else {
        const manager = await invokeApi("admin/create-organization-manager", {
          organization_id: organization.id,
          full_name: contactName,
          email: contactEmail,
          phone: managerPhone,
          initial_password: initialPassword,
          enabled_setting_types: type === "school" ? educationalSettingTypes : [],
        });
        if (manager.error || manager.data?.error) {
          if (manager.error?.code === "educational_settings_not_saved") {
            showError(manager.error.message);
            setOpen(false);
            resetForm();
            onSuccess();
            return;
          }
          showError(
            `הארגון נשמר, אך לא ניתן היה להשלים את כניסת מנהל/ת הארגון. ${manager.data?.error || manager.error?.message || "יש להשלים את הכניסה מול מנהל המערכת."}`,
          );
          return;
        }
        await logAuditAction("create_organization", "organization", undefined, {
          name,
          type,
          enabled_setting_types: type === "school" ? educationalSettingTypes : [],
        });
        await logAuditAction("create_organization_manager", "profile", manager.data?.user_id, {
          organization_id: organization.id,
          email: contactEmail,
        });
        showSuccess("הארגון נוצר ונשלחה הזמנה למנהל/ת הארגון");
        setOpen(false);
        resetForm();
        onSuccess();
      }
    } catch (e: any) {
      showError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2 h-10 text-sm">
          <Plus className="w-4 h-4" />
          הוסף ארגון חדש
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right">הוספת ארגון חדש</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="space-y-2">
            <Label htmlFor="new-organization-name">שם ארגון</Label>
            <Input id="new-organization-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label>סוג</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="clinic">קליניקה</SelectItem>
                <SelectItem value="school">גן / בית ספר</SelectItem>
                <SelectItem value="private">פרטי</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {type === "school" && <fieldset className="space-y-2 rounded-xl border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold">מסגרות חינוכיות בארגון *</legend>
            <p className="text-xs leading-5 text-slate-500">
              בחרו את כל המסגרות הקיימות בגן או בבית הספר. בהמשך אפשר לעדכן את הבחירה, ולשייך לכל ילד/ה מסגרת מתאימה.
            </p>
            <div className="max-h-48 space-y-2 overflow-y-auto">
              {EDUCATIONAL_SETTINGS.map((setting) => (
                <label key={setting.id} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={educationalSettingTypes.includes(setting.id)}
                    onChange={() => setEducationalSettingTypes((current) => current.includes(setting.id)
                      ? current.filter((item) => item !== setting.id)
                      : [...current, setting.id])}
                    disabled={loading}
                    data-testid={`checkbox-organization-setting-${setting.id}`}
                    className="mt-1"
                  />
                  <span>{setting.label}</span>
                </label>
              ))}
            </div>
          </fieldset>}
          <div className="space-y-2">
            <Label htmlFor="new-organization-address">כתובת</Label>
            <Input id="new-organization-address" value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-organization-phone">טלפון</Label>
            <Input id="new-organization-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-organization-manager-name">שם מנהל/ת בית הספר או הקליניקה</Label>
            <Input id="new-organization-manager-name" value={contactName} onChange={(e) => setContactName(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-organization-manager-email">אימייל כניסה של מנהל/ת הארגון</Label>
            <Input id="new-organization-manager-email" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} required />
          </div>
           <div className="space-y-2">
             <Label>טלפון מנהל/ת הארגון</Label>
             <Input value={managerPhone} onChange={(e) => setManagerPhone(e.target.value)} />
           </div>
           <div className="space-y-2">
             <Label htmlFor="organization-manager-initial-password">סיסמה ראשונית</Label>
             <Input
               id="organization-manager-initial-password"
               type="password"
               value={initialPassword}
               onChange={(e) => setInitialPassword(e.target.value)}
               required
               minLength={8}
               dir="ltr"
               className="text-left"
               autoComplete="new-password"
               placeholder="לפחות 8 תווים"
             />
           </div>
           <div className="space-y-2">
             <Label htmlFor="organization-manager-initial-password-confirmation">אימות סיסמה ראשונית</Label>
             <Input
               id="organization-manager-initial-password-confirmation"
               type="password"
               value={initialPasswordConfirmation}
               onChange={(e) => setInitialPasswordConfirmation(e.target.value)}
               required
               minLength={8}
               dir="ltr"
               className="text-left"
               autoComplete="new-password"
             />
           </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>מכסת מטפלים</Label>
              <Input type="number" value={maxTherapists} onChange={(e) => setMaxTherapists(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>מכסת ילדים</Label>
              <Input type="number" value={maxChildren} onChange={(e) => setMaxChildren(e.target.value)} />
            </div>
          </div>
          <div className="rounded-xl bg-primary/5 border border-primary/10 p-3 text-sm text-slate-600">
             מנהל/ת הארגון יתחבר/תתחבר עם הסיסמה הראשונית. בכניסה הראשונה תופיע חובה לבחור סיסמה קבועה.
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "צור ארגון והגדר מסגרות"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};
