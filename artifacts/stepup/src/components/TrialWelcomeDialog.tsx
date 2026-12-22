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
import { supabase } from "@/lib/supabase";
import {
  getPwaEnvironment,
  isPwaInstallGuideOpen,
  PWA_INSTALL_GUIDE_STATE_EVENT,
} from "@/lib/pwa-install";

// Also covers storage-restricted browsers during this page session.
const acknowledged = new Set<string>();

interface TrialWelcomeDialogProps {
  therapist: Therapist;
  onShown?: () => void;
}

export default function TrialWelcomeDialog({ therapist, onShown }: TrialWelcomeDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [pwaGuideOpen, setPwaGuideOpen] = React.useState(isPwaInstallGuideOpen);
  const freeChildLimit = DEFAULT_FREE_CHILD_LIMIT;
  React.useEffect(() => {
    const onGuideState = (event: Event) => {
      const detail = (event as CustomEvent<{ open?: boolean }>).detail;
      setPwaGuideOpen(detail?.open === true);
    };
    window.addEventListener(PWA_INSTALL_GUIDE_STATE_EVENT, onGuideState);
    setPwaGuideOpen(isPwaInstallGuideOpen());
    return () => window.removeEventListener(PWA_INSTALL_GUIDE_STATE_EVENT, onGuideState);
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    setOpen(false);
    if (
      therapist.subscriptionStatus !== "free" ||
      isSubscriptionBlocked(
        therapist.subscriptionStatus,
        therapist.paymentExempt,
        therapist.subscriptionExpiresAt,
      )
    ) {
      return;
    }
    if (pwaGuideOpen) return;
    const key = `stepup-free-welcome-seen:${therapist.id}`;
    const check = async () => {
      let locallySeen = acknowledged.has(therapist.id);
      try { locallySeen ||= window.localStorage.getItem(key) === "1"; } catch { /* restricted browser */ }
      // Account metadata prevents repeat welcomes across browsers and devices.
      const { data, error } = await supabase.auth.getUser();
      if (cancelled || error || data.user?.id !== therapist.id) return;
      if (data.user.user_metadata?.stepup_welcome_seen === true) {
        acknowledged.add(therapist.id);
        try { window.localStorage.setItem(key, "1"); } catch { /* account is authoritative */ }
        return;
      }
      if (locallySeen) {
        void supabase.auth.updateUser({ data: { stepup_welcome_seen: true } });
        return;
      }
      setOpen(true);
      onShown?.();
    };
    void check().catch(() => { /* Do not interrupt work when the preference cannot be loaded. */ });
    return () => { cancelled = true; };
  }, [
    therapist.id,
    therapist.subscriptionStatus,
    therapist.paymentExempt,
    therapist.subscriptionExpiresAt,
    onShown,
    pwaGuideOpen,
  ]);

  const showInstallGuideLink = !getPwaEnvironment().isStandalone;
  const dismiss = () => {
    acknowledged.add(therapist.id);
    try {
      window.localStorage.setItem(`stepup-free-welcome-seen:${therapist.id}`, "1");
    } catch {
      // The dialog should still close when storage is unavailable.
    }
    setOpen(false);
    void supabase.auth.updateUser({ data: { stepup_welcome_seen: true } }).catch(() => {
      // Local acknowledgment survives a temporary network outage; next mount retries.
    });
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
          {showInstallGuideLink && (
            <div className="rounded-xl border border-teal-100 bg-teal-50/70 p-3 text-sm text-slate-700">
              <p>אפשר להוסיף את StepUp למסך הבית ולפתוח אותה בנגיעה אחת.</p>
              <a
                href={`${import.meta.env.BASE_URL}install`}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-block font-semibold text-teal-800 hover:underline"
                onClick={dismiss}
              >
                למדריך התקנה לנייד
              </a>
            </div>
          )}
          <div className="rounded-2xl bg-primary/5 border border-primary/10 p-4">
            <p className="font-bold text-slate-900">
              חשבון חינמי קבוע
            </p>
            <p className="text-sm text-slate-600 mt-1">
               כל הכלים פתוחים, כולל הכלים החכמים, עבור עד {freeChildLimit} מטופל פעיל.
            </p>
          </div>

          <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-3 text-sm text-emerald-900">
            <p className="font-bold mb-1">
              ללא תשלום וללא תאריך תפוגה
            </p>
            <p>
              אפשר להשתמש בכלי המערכת ולנהל עד {freeChildLimit} מטופלים פעילים ללא הגבלת זמן.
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