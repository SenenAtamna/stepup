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
import { Pencil, Loader2 } from "lucide-react";
import { showSuccess, showError } from "@/utils/toast";
import { TherapistRow } from "@/hooks/use-all-therapists";
import { invokeApi } from "@/lib/apiClient";
import {
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  SUBSCRIPTION_STATUSES,
} from "@/lib/admin-catalog";

interface EditUserSubscriptionDialogProps {
  therapist: TherapistRow;
  onSuccess: () => void;
  children?: React.ReactNode;
}

function toDateInput(value?: string | null): string {
  if (!value) return "";
  return value.slice(0, 10);
}

export const EditUserSubscriptionDialog = ({
  therapist,
  onSuccess,
  children,
}: EditUserSubscriptionDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [expiresAt, setExpiresAt] = useState(toDateInput(therapist.subscription_expires_at));
  const [exempt, setExempt] = useState(therapist.payment_exempt || false);
  const [exemptReason, setExemptReason] = useState(therapist.payment_exempt_reason || "");
  const [exemptUntil, setExemptUntil] = useState(toDateInput(therapist.payment_exempt_until));
  const [isAdmin, setIsAdmin] = useState(therapist.is_admin || false);
  const [status, setStatus] = useState(therapist.subscription_status || "trial");
  const [paymentMethod, setPaymentMethod] = useState(therapist.payment_method || "");
  const [paymentStatus, setPaymentStatus] = useState(therapist.payment_status || "unpaid");
  const [paymentNotes, setPaymentNotes] = useState(therapist.payment_notes || "");
  const [extendMonths, setExtendMonths] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { error } = await invokeApi("admin/update-subscription", {
        user_id: therapist.id,
        subscription_status: status,
        subscription_expires_at: expiresAt || null,
        payment_exempt: exempt,
        payment_exempt_reason: exemptReason || null,
        payment_exempt_until: exemptUntil || null,
        payment_method: paymentMethod || null,
        payment_status: paymentStatus,
        payment_notes: paymentNotes || null,
        extend_months: extendMonths ? Number(extendMonths) : null,
        is_admin: isAdmin,
        old_status: therapist.subscription_status,
      });

      if (error) {
        showError(error.message);
      } else {
        showSuccess("המנוי עודכן בהצלחה!");
        setOpen(false);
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
        {children ?? (
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
            <Pencil className="w-4 h-4 text-slate-500" />
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right">
            עריכת מנוי - {therapist.full_name}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>סטטוס מנוי</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SUBSCRIPTION_STATUSES.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>תוקף עד</Label>
              <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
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
            <div className="space-y-2 sm:col-span-2">
              <Label>הערות</Label>
              <Textarea
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                rows={2}
                placeholder="אסמכתא, פרטי העברה, הערות פנימיות..."
              />
            </div>
          </div>

          <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 space-y-2">
            <Label htmlFor={`edit_extend_months_${therapist.id}`}>
              הארכת גישה למשתמש (אופציונלי)
            </Label>
            <div className="flex items-center gap-3">
              <Input
                id={`edit_extend_months_${therapist.id}`}
                type="number"
                min={1}
                max={36}
                step={1}
                value={extendMonths}
                onChange={(e) => setExtendMonths(e.target.value)}
                placeholder="מספר חודשים"
                className="max-w-40 bg-white"
              />
              <span className="text-sm text-slate-600">חודשים</span>
            </div>
            <p className="text-xs text-slate-600">
              ההארכה מתחילה מתאריך התוקף הקיים אם הוא עדיין בתוקף, אחרת מהיום.
              יש לסמן "שולם" לאחר קבלת התשלום; הבחירה תסמן את המנוי כפעיל ותחשב תאריך סיום חדש.
            </p>
          </div>

          <div className="space-y-2">
            <Label>פטור מתשלום</Label>
            <Select
              value={exempt ? "true" : "false"}
              onValueChange={(v) => setExempt(v === "true")}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="false">לא</SelectItem>
                <SelectItem value="true">כן</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {exempt && (
            <>
              <div className="space-y-2">
                <Label>סיבת פטור</Label>
                <Input
                  value={exemptReason}
                  onChange={(e) => setExemptReason(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>פטור עד תאריך</Label>
                <Input
                  type="date"
                  value={exemptUntil}
                  onChange={(e) => setExemptUntil(e.target.value)}
                />
              </div>
            </>
          )}
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id={`edit_is_admin_${therapist.id}`}
              checked={isAdmin}
              onChange={(e) => setIsAdmin(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary"
            />
            <Label htmlFor={`edit_is_admin_${therapist.id}`} className="text-sm cursor-pointer">
              מנהל מערכת
            </Label>
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "שמור שינויים"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};
