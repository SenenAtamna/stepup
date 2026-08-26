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
import { Check, Loader2 } from "lucide-react";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";
import { JoinRequest, Organization } from "@/lib/models";
import { logAuditAction } from "@/lib/audit";
import {
  DEFAULT_TRIAL_DAYS,
  PAYMENT_METHODS,
  defaultExpiryDate,
} from "@/lib/admin-catalog";
import { useSystemSettings } from "@/hooks/use-system-settings";

interface ApproveJoinRequestDialogProps {
  request: JoinRequest;
  organizations: Organization[];
  onSuccess: () => void;
}

export const ApproveJoinRequestDialog = ({
  request,
  organizations,
  onSuccess,
}: ApproveJoinRequestDialogProps) => {
  const { getNumeric } = useSystemSettings();
  const trialDays = getNumeric("trial_days", DEFAULT_TRIAL_DAYS);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("active");
  const [expiresAt, setExpiresAt] = useState(defaultExpiryDate(Math.max(trialDays, 30)));
  const [paymentMethod, setPaymentMethod] = useState("bit");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const [institution, setInstitution] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentMethod) {
      showError("יש לבחור אופן תשלום (BIT או העברה בנקאית)");
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await invokeApi("admin/join-requests", {
        action: "approve",
        id: request.id,
        subscription_status: status,
        subscription_expires_at: expiresAt || null,
        payment_method: paymentMethod,
        payment_status: "paid",
        payment_notes: paymentNotes || null,
        organization_id: organizationId || null,
        institution: institution || null,
        license_number: licenseNumber || null,
      });
      if (error || data?.error) {
        showError(data?.error || error?.message || "שגיאה באישור הבקשה");
        return;
      }
      await logAuditAction("approve_join_request", "join_request", request.id, {
        email: request.email,
        user_id: data?.user_id,
      });
      showSuccess(
        data?.emailed
          ? "Welcome to StepUp app — נשלח מייל ברוכים הבאים"
          : "הגישה אושרה",
      );
      setOpen(false);
      onSuccess();
    } catch (err: any) {
      showError(err.message || "שגיאה בלתי צפויה");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1 h-8 text-xs">
          <Check className="w-3.5 h-3.5" />
          אשר לאחר תשלום
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right">אישור גישה — {request.full_name}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-slate-500">
           אשרו רק אחרי שהתקבל תשלום ב-BIT או בהעברה בנקאית. יישלח מייל ברוכים הבאים ללא קישור להגדרת סיסמה.
        </p>
        <div className="rounded-xl bg-slate-50 p-3 text-sm space-y-1">
          <p><span className="text-slate-500">אימייל:</span> {request.email}</p>
          {request.phone ? <p><span className="text-slate-500">טלפון:</span> {request.phone}</p> : null}
          <p><span className="text-slate-500">מקצוע:</span> {request.profession}</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
           <div className="space-y-2">
             <Label>מוסד / מקום עבודה</Label>
             <Input value={institution} onChange={(e) => setInstitution(e.target.value)} />
           </div>
           <div className="space-y-2">
             <Label>מספר רישיון</Label>
             <Input value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} />
           </div>
          <div className="space-y-2">
            <Label>אופן תשלום שהתקבל</Label>
            <Select value={paymentMethod} onValueChange={setPaymentMethod}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_METHODS.map((method) => (
                  <SelectItem key={method.value} value={method.value}>
                    {method.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>סטטוס מנוי</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">פעיל</SelectItem>
                <SelectItem value="trial">תקופת ניסיון</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>תוקף עד</Label>
            <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>ארגון (אופציונלי)</Label>
            <Select value={organizationId || "none"} onValueChange={(v) => setOrganizationId(v === "none" ? "" : v)}>
              <SelectTrigger>
                <SelectValue placeholder="ללא ארגון" />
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
          <div className="space-y-2">
            <Label>הערות / אסמכתא</Label>
            <Textarea
              value={paymentNotes}
              onChange={(e) => setPaymentNotes(e.target.value)}
              rows={2}
            />
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
             {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "אשר ושלח מייל ברוכים הבאים"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};
