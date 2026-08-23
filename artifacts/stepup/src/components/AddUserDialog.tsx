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
import { Plus, Loader2, Copy, Check } from "lucide-react";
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
import { useSystemSettings } from "@/hooks/use-system-settings";

interface AddUserDialogProps {
  organizations: Organization[];
  onSuccess: () => void;
}

export const AddUserDialog = ({ organizations, onSuccess }: AddUserDialogProps) => {
  const { getNumeric } = useSystemSettings();
  const trialDays = getNumeric("trial_days", DEFAULT_TRIAL_DAYS);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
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
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string;
    password: string;
    emailed: boolean;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const resetForm = () => {
    setFullName("");
    setEmail("");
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
    setCreatedCredentials(null);
    setCopied(false);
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
    setLoading(true);
    try {
      const { data, error } = await invokeApi("create-user", {
        email,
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
        if (data?.temporary_password) {
          setCreatedCredentials({
            email,
            password: String(data.temporary_password),
            emailed: Boolean(data.emailed),
          });
          showSuccess(
            data.emailed
              ? "Welcome to StepUp app — הסיסמה נשלחה למייל"
              : "המשתמש נוצר. העתיקו את הסיסמה ושלחו אותה ידנית",
          );
        } else {
          showSuccess("המשתמש נוצר ונשלחה סיסמה למייל");
          setOpen(false);
          resetForm();
        }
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
          <DialogTitle className="text-right">
            {createdCredentials ? "Welcome to StepUp app" : "הוספת משתמש חדש"}
          </DialogTitle>
        </DialogHeader>
        {createdCredentials ? (
          <div className="space-y-4 mt-2">
            <p className="text-sm text-slate-600">
              {createdCredentials.emailed
                ? "סיסמה זמנית נוצרה ונשלחה למייל. אפשר גם להעתיק אותה מכאן."
                : "המייל לא נשלח אוטומטית. העתיקו את הסיסמה ושלחו אותה למשתמש."}
            </p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-sm">
              <p dir="ltr" className="text-left"><span className="text-slate-500">Email:</span> {createdCredentials.email}</p>
              <p dir="ltr" className="text-left font-mono"><span className="text-slate-500">Password:</span> {createdCredentials.password}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full gap-2"
              onClick={async () => {
                await navigator.clipboard.writeText(
                  `Welcome to StepUp app\nEmail: ${createdCredentials.email}\nPassword: ${createdCredentials.password}`,
                );
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? "הועתק" : "העתק פרטי כניסה"}
            </Button>
            <Button type="button" className="w-full" onClick={() => { setOpen(false); resetForm(); }}>
              סגור
            </Button>
          </div>
        ) : (
        <>
        <p className="text-xs text-slate-500">
          המערכת תיצור סיסמה זמנית ותשלח אותה למייל עם הודעת Welcome to StepUp app.
        </p>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2 sm:col-span-2">
              <Label>שם מלא</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>אימייל לכניסה</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                dir="ltr"
                className="text-left"
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>מספר טלפון</Label>
              <Input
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
              <Label>מספר זהות (אופציונלי)</Label>
              <Input value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>מקצוע</Label>
              <Select value={profession} onValueChange={setProfession}>
                <SelectTrigger>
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
              <Label>מספר רישיון</Label>
              <Input value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>מוסד</Label>
              <Input value={institution} onChange={(e) => setInstitution(e.target.value)} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>ארגון / מוסד במערכת</Label>
              <Select value={organizationId || "none"} onValueChange={(v) => setOrganizationId(v === "none" ? "" : v)}>
                <SelectTrigger>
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
                <Label>סטטוס מנוי</Label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="trial">תקופת ניסיון</SelectItem>
                    <SelectItem value="active">פעיל</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>תוקף עד</Label>
                <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>אופן תשלום</Label>
                <Select value={paymentMethod || "none"} onValueChange={(v) => setPaymentMethod(v === "none" ? "" : v)}>
                  <SelectTrigger>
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
                <Label>סטטוס תשלום</Label>
                <Select value={paymentStatus} onValueChange={setPaymentStatus}>
                  <SelectTrigger>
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
                <Label>הערות תשלום</Label>
                <Textarea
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
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "צור משתמש ושלח סיסמה למייל"}
          </Button>
        </form>
        </>
        )}
      </DialogContent>
    </Dialog>
  );
};
