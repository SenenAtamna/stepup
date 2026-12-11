import React, { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Mail, Sparkles } from "lucide-react";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";

interface WhatsNewEmailOptInPromptProps {
  userId?: string;
  emailVerified: boolean;
  isAdmin: boolean;
  hasRealChild: boolean;
  isDashboardRoute: boolean;
  trialWelcomeShownThisSession: boolean;
  childrenLoading: boolean;
}

type PromptState = "loading" | "hidden" | "open";

function dismissalKey(userId: string): string {
  return `stepup:whats-new-email-opt-in:v1:${userId}`;
}

export function WhatsNewEmailOptInPrompt({
  userId,
  emailVerified,
  isAdmin,
  hasRealChild,
  isDashboardRoute,
  trialWelcomeShownThisSession,
  childrenLoading,
}: WhatsNewEmailOptInPromptProps) {
  const [state, setState] = useState<PromptState>("loading");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    if (
      !userId ||
      !emailVerified ||
      isAdmin ||
      !hasRealChild ||
      !isDashboardRoute ||
      childrenLoading ||
      trialWelcomeShownThisSession
    ) {
      setState("hidden");
      return () => {
        active = false;
      };
    }

    const key = dismissalKey(userId);
    try {
      if (window.localStorage.getItem(key) === "dismissed") {
        setState("hidden");
        return () => {
          active = false;
        };
      }
    } catch {
      // If storage is unavailable, the prompt can still be dismissed for this session.
    }

    setState("loading");
    void invokeApi("email-marketing-preferences", {}, { method: "GET", cache: "no-store" }).then(
      ({ data, error }) => {
        if (!active) return;
        if (
          error ||
          typeof data?.preferenceSet !== "boolean" ||
          typeof data?.subscribed !== "boolean"
        ) {
          setState("hidden");
          return;
        }
        setState(data.preferenceSet ? "hidden" : "open");
      },
    ).catch(() => {
      if (active) setState("hidden");
    });

    return () => {
      active = false;
    };
  }, [
    childrenLoading,
    emailVerified,
    hasRealChild,
    isAdmin,
    isDashboardRoute,
    trialWelcomeShownThisSession,
    userId,
  ]);

  const dismiss = () => {
    if (userId) {
      try {
        window.localStorage.setItem(dismissalKey(userId), "dismissed");
      } catch {
        // The state change below is sufficient for this app session.
      }
    }
    setState("hidden");
  };

  const optIn = async () => {
    if (!userId || saving) return;
    setSaving(true);
    const { data, error } = await invokeApi(
      "email-marketing-preferences",
      { subscribed: true },
      { method: "PUT" },
    );
    setSaving(false);
    if (error || data?.subscribed !== true || data?.preferenceSet !== true) {
      showError(error?.message || data?.error || "לא ניתן לשמור את הבחירה כרגע.");
      return;
    }
    setState("hidden");
    showSuccess("נרשמת לקבלת עדכונים במייל. אפשר לבטל בכל עת.");
  };

  return (
    <Dialog
      open={state === "open"}
      onOpenChange={(open) => {
        if (!open && state === "open" && !saving) dismiss();
      }}
    >
      <DialogContent
        dir="rtl"
        className="w-[calc(100vw-2rem)] max-w-md rounded-2xl p-5 sm:p-6"
        data-testid="whats-new-email-opt-in-prompt"
      >
        <DialogHeader className="text-right">
          <DialogTitle className="flex items-center gap-2 text-right text-lg font-bold text-slate-900">
            <Sparkles className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            מה חדש ב-STEPUP?
          </DialogTitle>
          <DialogDescription className="text-right leading-6 text-slate-600">
            נוספו יכולות חדשות לעבודה החינוכית והטיפולית:
          </DialogDescription>
        </DialogHeader>

        <ul className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <li><strong>תח״י:</strong> בניית תוכנית חינוכית יחידנית ומטרות מדידות.</li>
          <li><strong>תל״א משותפת:</strong> חיבור עבודת הצוות למטרות ולתיעוד.</li>
          <li><strong>גננת:</strong> התאמה לעבודה בגן; שבעה מקצועות נתמכים במערכת.</li>
        </ul>

        <section
          aria-labelledby="whats-new-email-opt-in-title"
          className="space-y-3 rounded-xl border border-primary/20 bg-primary/[0.05] p-4 text-right"
          data-testid="whats-new-email-opt-in-choice"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 rounded-full bg-white p-2 text-primary shadow-sm">
              <Mail className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h3
                id="whats-new-email-opt-in-title"
                className="text-sm font-semibold text-slate-900"
              >
                רוצה לקבל עדכונים במייל?
              </h3>
              <p className="text-sm leading-6 text-slate-600">
                ההרשמה לבחירתך, נפרדת לחלוטין מהודעות שירות ב-WhatsApp או ב-SMS,
                ואפשר לבטל אותה בכל עת בהגדרות.
              </p>
            </div>
          </div>
        </section>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            className="min-h-12 flex-1 gap-2"
            onClick={() => void optIn()}
            disabled={saving}
            data-testid="whats-new-email-opt-in"
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            {saving ? "שומר…" : "כן, אני מסכים/ה לקבל עדכונים במייל"}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-12 flex-1"
            onClick={dismiss}
            disabled={saving}
            data-testid="whats-new-email-dismiss"
          >
            לא כרגע
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
