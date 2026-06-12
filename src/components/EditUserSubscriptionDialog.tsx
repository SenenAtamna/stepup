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
import { Pencil, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { showSuccess, showError } from "@/utils/toast";
import { TherapistRow } from "@/hooks/use-all-therapists";
import { logAuditAction } from "@/lib/audit";

interface EditUserSubscriptionDialogProps {
  therapist: TherapistRow;
  onSuccess: () => void;
}

export const EditUserSubscriptionDialog = ({
  therapist,
  onSuccess,
}: EditUserSubscriptionDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [subscriptionStatus, setSubscriptionStatus] = useState(therapist.subscription_status || "free");
  const [expiresAt, setExpiresAt] = useState(therapist.subscription_expires_at || "");
  const [exempt, setExempt] = useState(therapist.payment_exempt || false);
  const [exemptReason, setExemptReason] = useState(therapist.payment_exempt_reason || "");
  const [exemptUntil, setExemptUntil] = useState(therapist.payment_exempt_until || "");
  const [isAdmin, setIsAdmin] = useState(therapist.is_admin || false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({
          subscription_status: subscriptionStatus,
          subscription_expires_at: expiresAt || null,
          payment_exempt: exempt,
          payment_exempt_reason: exemptReason || null,
          payment_exempt_until: exemptUntil || null,
          is_admin: isAdmin,
        })
        .eq("id", therapist.id);

      if (error) {
        showError(error.message);
      } else {
        await supabase.from("billing_history").insert({
          therapist_id: therapist.id,
          action_type: "subscription_change",
          old_value: therapist.subscription_status,
          new_value: subscriptionStatus,
          notes: exempt ? `פטור: ${exemptReason}` : undefined,
        });
        await logAuditAction("update_subscription", "profile", therapist.id, {
          name: therapist.full_name,
          old_tier: therapist.subscription_status,
          new_tier: subscriptionStatus,
          exempt,
          is_admin: isAdmin,
        });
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
        <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
          <Pencil className="w-4 h-4 text-slate-500" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right">
            עריכת מנוי - {therapist.full_name}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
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
          <div className="space-y-2">
            <Label>תאריך תפוגה</Label>
            <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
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
              id="edit_is_admin"
              checked={isAdmin}
              onChange={(e) => setIsAdmin(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary"
            />
            <Label htmlFor="edit_is_admin" className="text-sm cursor-pointer">מנהל מערכת</Label>
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "שמור שינויים"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};
