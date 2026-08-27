import React from "react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Check, CreditCard, Sparkles, Users } from "lucide-react";
import { Therapist } from "@/lib/models";
import {
  DEFAULT_MONTHLY_PRICE_PER_THERAPIST,
  DEFAULT_TRIAL_CHILD_LIMIT,
  DEFAULT_TRIAL_DAYS,
  DEFAULT_YEARLY_PRICE_PER_THERAPIST,
  SETTING_KEYS,
} from "@/lib/admin-catalog";
import { isSubscriptionBlocked } from "@/lib/subscription";
import { useSystemSettings } from "@/hooks/use-system-settings";

interface TrialWelcomeDialogProps {
  therapist: Therapist;
}

function remainingTrialDays(expiresAt?: string): number {
  if (!expiresAt) return DEFAULT_TRIAL_DAYS;
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(expiresAt)
    ? new Date(`${expiresAt}T23:59:59.999Z`)
    : new Date(expiresAt);
  if (Number.isNaN(parsed.getTime())) return DEFAULT_TRIAL_DAYS;
  return Math.max(0, Math.ceil((parsed.getTime() - Date.now()) / 86_400_000));
}

export default function TrialWelcomeDialog({ therapist }: TrialWelcomeDialogProps) {
  const { getNumeric, getValue } = useSystemSettings();
  const [open, setOpen] = React.useState(false);
  const trialDaysLeft = remainingTrialDays(therapist.subscriptionExpiresAt);
  const monthlyPrice = getNumeric(
    SETTING_KEYS.monthlyPricePerTherapist,
    DEFAULT_MONTHLY_PRICE_PER_THERAPIST,
  );
  const yearlyPrice = getNumeric(
    SETTING_KEYS.yearlyPricePerTherapist,
    DEFAULT_YEARLY_PRICE_PER_THERAPIST,
  );
  const trialChildLimit = getNumeric(
    SETTING_KEYS.trialChildLimit,
    DEFAULT_TRIAL_CHILD_LIMIT,
  );
  const paymentInstructions =
    getValue(SETTING_KEYS.paymentInstructions) ||
    "התשלום מתבצע באמצעות BIT או העברה בנקאית. לקבלת פרטים, פנו למנהל המערכת.";

  React.useEffect(() => {
    if (
      therapist.subscriptionStatus !== "trial" ||
      isSubscriptionBlocked(
        therapist.subscriptionStatus,
        therapist.paymentExempt,
        therapist.subscriptionExpiresAt,
      )
    ) {
      return;
    }
    const key = `stepup-trial-welcome-seen:${therapist.id}`;
    try {
      if (window.localStorage.getItem(key) !== "1") {
        setOpen(true);
      }
    } catch {
      setOpen(true);
    }
  }, [
    therapist.id,
    therapist.subscriptionStatus,
    therapist.paymentExempt,
    therapist.subscriptionExpiresAt,
  ]);

  const dismiss = () => {
    try {
      window.localStorage.setItem(`stepup-trial-welcome-seen:${therapist.id}`, "1");
    } catch {
      // The dialog should still close when storage is unavailable.
    }
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) dismiss(); }}>
      <DialogContent className="sm:max-w-lg" dir="rtl">
        <DialogHeader className="text-right">
          <DialogTitle className="flex items-center gap-2 text-xl">
            <Sparkles className="h-5 w-5 text-primary" />
            ברוכים הבאים ל‑StepUp{therapist.getFirstName() ? `, ${therapist.getFirstName()}` : ""}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-right">
          <p className="text-slate-600">
            שמחים לצרף אותך למערכת החכמה לניהול מטופלים, תיעוד מפגשים,
            הפקת דוחות ותכנון טיפולי.
          </p>
          <div className="rounded-2xl bg-primary/5 border border-primary/10 p-4">
            <p className="font-bold text-slate-900">
              תקופת ניסיון: {trialDaysLeft} ימים נותרו
            </p>
            <p className="text-sm text-slate-600 mt-1">
              כל הכלים פתוחים, כולל AI, עד {trialChildLimit} מטופלים פעילים.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border bg-slate-50 p-3">
              <CreditCard className="h-4 w-4 text-primary mb-2" />
              <p className="text-sm font-bold">חודשי</p>
              <p className="text-lg font-black">₪{monthlyPrice}</p>
              <p className="text-xs text-slate-500">לכל מטפל/ת</p>
            </div>
            <div className="rounded-xl border bg-blue-50 p-3">
              <Check className="h-4 w-4 text-blue-600 mb-2" />
              <p className="text-sm font-bold">שנתי</p>
              <p className="text-lg font-black">₪{yearlyPrice}</p>
              <p className="text-xs text-slate-500">לכל מטפל/ת</p>
            </div>
          </div>

          <div className="rounded-xl bg-amber-50 border border-amber-100 p-3 text-sm text-amber-900">
            <p className="font-bold mb-1">אפשרויות תשלום</p>
            <p className="whitespace-pre-line">{paymentInstructions}</p>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Users className="h-4 w-4 shrink-0" />
            לאחר תקופת הניסיון, הגישה תיסגר אוטומטית עד לעדכון המנוי על ידי מנהל המערכת.
          </div>
        </div>

        <DialogFooter className="mt-2">
          <Button className="w-full" onClick={dismiss}>
            הבנתי, כניסה למערכת
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}