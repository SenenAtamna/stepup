import React from "react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Sparkles, Users } from "lucide-react";
import { Therapist } from "@/lib/models";
import {
  DEFAULT_FREE_CHILD_LIMIT,
} from "@/lib/admin-catalog";
import { isSubscriptionBlocked } from "@/lib/subscription";

interface TrialWelcomeDialogProps {
  therapist: Therapist;
}

export default function TrialWelcomeDialog({ therapist }: TrialWelcomeDialogProps) {
  const [open, setOpen] = React.useState(false);
  const freeChildLimit = DEFAULT_FREE_CHILD_LIMIT;
  const isFree = therapist.subscriptionStatus === "free";

  React.useEffect(() => {
    if (
      !["free", "trial"].includes(therapist.subscriptionStatus) ||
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
              {isFree ? "חשבון חינמי קבוע" : "תקופת ניסיון"}
            </p>
            <p className="text-sm text-slate-600 mt-1">
              כל הכלים פתוחים, כולל AI, עבור עד {freeChildLimit} מטופל פעיל.
            </p>
          </div>

          <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-3 text-sm text-emerald-900">
            <p className="font-bold mb-1">
              {isFree ? "ללא תשלום וללא תאריך תפוגה" : "תקופת ניסיון פעילה"}
            </p>
            <p>
              {isFree
                ? "אפשר להשתמש בכלי המערכת ולנהל מטופל פעיל אחד ללא הגבלת זמן."
                : "הגישה פתוחה במהלך תקופת הניסיון הנוכחית."}
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Users className="h-4 w-4 shrink-0" />
            אפשר להמשיך להשתמש בחשבון כל עוד הוא פעיל.
          </div>
          <a
            href={`${import.meta.env.BASE_URL}privacy`}
            className="text-right text-sm font-semibold text-primary hover:underline"
            onClick={dismiss}
          >
            לקריאת מרכז הפרטיות לפני שמתחילים
          </a>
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