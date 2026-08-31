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
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Loader2 } from "lucide-react";
import { invokeApi } from "@/lib/apiClient";
import { showSuccess, showError } from "@/utils/toast";
import { Organization } from "@/lib/models";
import { logAuditAction } from "@/lib/audit";
import { APP_PROFESSION_LABELS } from "@/utils/profession-form-config";
import {
  DEFAULT_TRIAL_DAYS,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  defaultExpiryDate,
  isValidPhone,
} from "@/lib/admin-catalog";

interface AddUserDialogProps {
  organizations: Organization[];
  onSuccess: () => void;
}

export const AddUserDialog = ({ organizations, onSuccess }: AddUserDialogProps) => {
  const trialDays = DEFAULT_TRIAL_DAYS;
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [phone, setPhone] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [profession, setProfession] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [institution, setInstitution] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [status, setStatus] = useState("trial");
  const [expiresAt, setExpiresAt] = useState(defaultExpiryDate(trialDays));
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("unpaid");
  const [paymentNotes, setPaymentNotes] = useState("");

  const resetForm = () => {
    setFullName("");
    setEmail("");
    setPassword("");
    setPasswordConfirmation("");
    setPhone("");
    setIdNumber("");
    setProfession("");
    setLicenseNumber("");
    setInstitution("");
    setOrganizationId("");
    setIsAdmin(false);
    setStatus("trial");
    setExpiresAt(defaultExpiryDate(trialDays));
    setPaymentMethod("");
    setPaymentStatus("unpaid");
    setPaymentNotes("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profession) {
      showError("יש לבחור מקצוע מהרשימה");
      return;
    }
    if (!isValidPhone(phone)) {
      showError("יש למלא מספר טלפון תקין, למשל 050-1234567");
      return;
    }
    if (password.length < 8) {
      showError("הסיסמה חייבת להכיל לפחות 8 תווים");
      return;
    }
    if (password !== passwordConfirmation) {
      showError("הסיסמאות אינן תואמות");
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await invokeApi("create-user", {
        email,
        password,
        full_name: fullName,
        phone,
        id_number: idNumber || null,
        profession,
        license_number: licenseNumber,
        institution,
        organization_id: organizationId || null,
        subscription_status: status,
        subscription_expires_at: expiresAt || null,
        payment_method: paymentMethod || null,
        payment_status: paymentStatus,
        payment_notes: paymentNotes || null,
        is_admin: isAdmin,
      });

      if (error || data?.error) {
        showError(data?.error || error?.message || "שגיאה ביצירת משתמש");
      } else {
        await logAuditAction("create_user", "profile", data?.user_id, {
          full_name: fullName,
          email,
          invited: true,
          emailed: Boolean(data?.emailed),
        });
        showSuccess(
          data?.emailed
            ? "Welcome to StepUp app — נשלח מייל ברוכים הבאים"
            : "המשתמש נוצר",
        );
        setOpen(false);
        resetForm();
        onSuccess();
      }
    } catch (e: any) {
      showError(e.message || "שגיאה בלתי צפויה");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) resetForm(); }}>
      <DialogTrigger asChild>
        <Button className="gap-2 h-10 text-sm">
          <Plus className="w-4 h-4" />
          הוסף משתמש חדש
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right">הוספת משתמש חדש</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-slate-500">
          יישלח מייל ברוכים הבאים ללא קישור להגדרת סיסמה. יש להעביר את הסיסמה למשתמש באופן מאובטח.
        </p>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="add-user-full-name">שם מלא</Label>
              <Input id="add-user-full-name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="add-user-email">אימייל לכניסה</Label>
              <Input
                id="add-user-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                dir="ltr"
                className="text-left"
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="add-user-password">סיסמה ראשונית</Label>
              <Input
                id="add-user-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                dir="ltr"
                className="text-left"
                autoComplete="new-password"
                placeholder="לפחות 8 תווים"
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="add-user-password-confirmation">אימות סיסמה</Label>
              <Input
                id="add-user-password-confirmation"
                type="password"
                value={passwordConfirmation}
                onChange={(e) => setPasswordConfirmation(e.target.value)}
                required
                minLength={8}
                dir="ltr"
                className="text-left"
                autoComplete="new-password"
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="add-user-phone">מספר טלפון</Label>
              <Input
                id="add-user-phone"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                dir="ltr"
                className="text-left"
                placeholder="050-1234567"
                autoComplete="tel"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-user-id-number">מספר זהות (אופציונלי)</Label>
              <Input id="add-user-id-number" value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-user-profession">מקצוע</Label>
              <Select value={profession} onValueChange={setProfession}>
                <SelectTrigger id="add-user-profession">
                  <SelectValue placeholder="בחר מקצוע" />
                </SelectTrigger>
                <SelectContent>
                  {APP_PROFESSION_LABELS.map((label) => (
                    <SelectItem key={label} value={label}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-user-license-number">מספר רישיון</Label>
              <Input id="add-user-license-number" value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-user-institution">מוסד</Label>
              <Input id="add-user-institution" value={institution} onChange={(e) => setInstitution(e.target.value)} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="add-user-organization">ארגון / מוסד במערכת</Label>
              <Select value={organizationId || "none"} onValueChange={(v) => setOrganizationId(v === "none" ? "" : v)}>
                <SelectTrigger id="add-user-organization">
                  <SelectValue placeholder="בחר ארגון (אופציונלי)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">ללא ארגון</SelectItem>
                  {organizations.map((org) => (
                    <SelectItem key={org.id} value={org.id}>
                      {org.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 space-y-4">
            <p className="text-sm font-bold text-slate-800">מנוי ותשלום</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="add-user-subscription-status">סטטוס מנוי</Label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger id="add-user-subscription-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="trial">תקופת ניסיון</SelectItem>
                    <SelectItem value="active">פעיל</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="add-user-expires-at">תוקף עד</Label>
                <Input id="add-user-expires-at" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="add-user-payment-method">אופן תשלום</Label>
                <Select value={paymentMethod || "none"} onValueChange={(v) => setPaymentMethod(v === "none" ? "" : v)}>
                  <SelectTrigger id="add-user-payment-method">
                    <SelectValue placeholder="לא צוין" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">לא צוין</SelectItem>
                    {PAYMENT_METHODS.map((method) => (
                      <SelectItem key={method.value} value={method.value}>
                        {method.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="add-user-payment-status">סטטוס תשלום</Label>
                <Select value={paymentStatus} onValueChange={setPaymentStatus}>
                  <SelectTrigger id="add-user-payment-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_STATUSES.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="add-user-payment-notes">הערות תשלום</Label>
                <Textarea
                  id="add-user-payment-notes"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  rows={2}
                  placeholder="מספר אסמכתא, תאריך העברה, הערות פנימיות..."
                />
              </div>
            </div>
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
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "צור משתמש ושלח מייל כניסה"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};
