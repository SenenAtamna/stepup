import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  getMetaTrackingConsent,
  META_CONSENT_CHANGE_EVENT,
  setMetaTrackingConsent,
  trackMetaConsentChoice,
  type MetaTrackingConsent as ConsentValue,
} from "@/lib/meta-pixel";

const CONSENT_PROMPT_ROUTES = new Set(["/", "/join", "/pricing", "/privacy"]);

function useMetaConsentChoice() {
  const [consent, setConsent] = useState<ConsentValue>(getMetaTrackingConsent);

  useEffect(() => {
    const refresh = () => setConsent(getMetaTrackingConsent());
    window.addEventListener(META_CONSENT_CHANGE_EVENT, refresh);
    window.addEventListener("storage", refresh);

    return () => {
      window.removeEventListener(META_CONSENT_CHANGE_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const choose = (
    value: Exclude<ConsentValue, null>,
    surface: "banner" | "privacy_center",
    pathname: string,
  ) => {
    setMetaTrackingConsent(value);
    trackMetaConsentChoice(pathname, value, surface);
    setConsent(value);
  };

  return { consent, choose };
}

export function MetaTrackingConsentBanner() {
  const { pathname } = useLocation();
  const { consent, choose } = useMetaConsentChoice();

  if (!CONSENT_PROMPT_ROUTES.has(pathname) || consent !== null) return null;

  return (
    <aside
      dir="rtl"
      aria-label="בחירת העדפות מדידה"
      className="fixed inset-x-3 bottom-3 z-[80] mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_16px_60px_rgba(15,23,42,0.2)] sm:bottom-5 sm:p-5"
    >
      <h2 className="text-sm font-bold text-slate-900 sm:text-base">
        בחירה בנושא מדידה
      </h2>
      <p className="mt-1.5 text-xs leading-5 text-slate-600 sm:text-sm sm:leading-6">
        באישור, Meta תמדוד ביקורים והרשמות בדפים הציבוריים בלבד. לא נשלחים אליה
        פרטים שמוזנים בטופס או מידע מתיקי מטופלים. אפשר לשנות את הבחירה במרכז
        הפרטיות.
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/privacy"
          className="text-xs font-semibold text-primary underline-offset-4 hover:underline sm:text-sm"
        >
          פרטים נוספים
        </Link>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-9 rounded-xl px-4 text-xs sm:text-sm"
            onClick={() => choose("rejected", "banner", pathname)}
          >
            לדחות
          </Button>
          <Button
            type="button"
            className="h-9 rounded-xl px-4 text-xs sm:text-sm"
            onClick={() => choose("accepted", "banner", pathname)}
          >
            לאשר מדידה
          </Button>
        </div>
      </div>
    </aside>
  );
}

export function MetaTrackingPreferences() {
  const { pathname } = useLocation();
  const { consent, choose } = useMetaConsentChoice();
  const status = consent === "accepted"
    ? "המדידה מאושרת"
    : consent === "rejected"
      ? "המדידה נדחתה"
      : "עדיין לא נבחרה העדפה";

  return (
    <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-semibold text-slate-900">{status}</p>
          <p className="mt-1 text-xs leading-5 text-slate-600 sm:text-sm">
            אפשר לאשר או לדחות מדידה של ביקורים והרשמות בעמודים הציבוריים.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            type="button"
            variant={consent === "rejected" ? "default" : "outline"}
            className="h-9 rounded-xl px-3 text-xs sm:text-sm"
            aria-pressed={consent === "rejected"}
            onClick={() => choose("rejected", "privacy_center", pathname)}
          >
            לכבות
          </Button>
          <Button
            type="button"
            variant={consent === "accepted" ? "default" : "outline"}
            className="h-9 rounded-xl px-3 text-xs sm:text-sm"
            aria-pressed={consent === "accepted"}
            onClick={() => choose("accepted", "privacy_center", pathname)}
          >
            לאפשר
          </Button>
        </div>
      </div>
    </div>
  );
}
