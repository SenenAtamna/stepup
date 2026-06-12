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
import { Organization } from "@/lib/models";
import { logAuditAction } from "@/lib/audit";

interface AddUserDialogProps {
  organizations: Organization[];
  onSuccess: () => void;
}

export const AddUserDialog = ({ organizations, onSuccess }: AddUserDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [idNumber, setIdNumber] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [profession, setProfession] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [institution, setInstitution] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const [subscriptionStatus, setSubscriptionStatus] = useState("free");
  const [isAdmin, setIsAdmin] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("create-user", {
        body: {
          id_number: idNumber,
          password,
          full_name: fullName,
          profession,
          license_number: licenseNumber,
          institution,
          organization_id: organizationId || null,
          subscription_status: subscriptionStatus,
          is_admin: isAdmin,
        },
      });

      if (error || data?.error) {
        showError(data?.error || error?.message || "שגיאה ביצירת משתמש");
      } else {
        await logAuditAction("create_user", "profile", data?.user_id, { full_name: fullName, id_number: idNumber });
        showSuccess("המשתמש נוצר בהצלחה!");
        setOpen(false);
        setIdNumber("");
        setPassword("");
        setFullName("");
        setProfession("");
        setLicenseNumber("");
        setInstitution("");
        setOrganizationId("");
        setSubscriptionStatus("free");
        setIsAdmin(false);
        onSuccess();
      }
    } catch (e: any) {
      showError(e.message || "שגיאה בלתי צפויה");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2 h-10 text-sm">
          <Plus className="w-4 h-4" />
          הוסף משתמש חדש
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right">הוספת משתמש חדש</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="space-y-2">
            <Label>שם מלא</Label>
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label>מספר זהות</Label>
            <Input value={idNumber} onChange={(e) => setIdNumber(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label>סיסמה</Label>
            <Input type="text" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label>מקצוע</Label>
            <Input value={profession} onChange={(e) => setProfession(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>מספר רישיון</Label>
            <Input value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>מוסד</Label>
            <Input value={institution} onChange={(e) => setInstitution(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>ארגון</Label>
            <Select value={organizationId} onValueChange={setOrganizationId}>
              <SelectTrigger>
                <SelectValue placeholder="בחר ארגון (אופציונלי)" />
              </SelectTrigger>
              <SelectContent>
                {organizations.map((org) => (
                  <SelectItem key={org.id} value={org.id}>
                    {org.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>חבילה</Label>
            <Select value={subscriptionStatus} onValueChange={setSubscriptionStatus}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="free">חינם</SelectItem>
                <SelectItem value="small">Small</SelectItem>
                <SelectItem value="pro">Pro</SelectItem>
                <SelectItem value="clinic">קליניקה</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="is_admin"
              checked={isAdmin}
              onChange={(e) => setIsAdmin(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary"
            />
            <Label htmlFor="is_admin" className="text-sm cursor-pointer">מנהל מערכת</Label>
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "צור משתמש"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};
