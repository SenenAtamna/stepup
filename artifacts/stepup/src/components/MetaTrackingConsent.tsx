import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { CircleCheck, CircleX, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getMetaTrackingConsent,
  META_CONSENT_CHANGE_EVENT,
  setMetaTrackingConsent,
  trackMetaConsentChoice,
  type MetaTrackingConsent as ConsentValue,
} from "@/lib/meta-pixel";

const CONSENT_PROMPT_ROUTES = new Set(["/", "/join", "/pricing", "/privacy"]);
const consentChoiceButtonClasses =
  "h-11 w-full rounded-xl border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 shadow-sm transition-colors hover:border-teal-300 hover:bg-teal-50 focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2";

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
  const positionClasses = pathname === "/join"
    ? "relative mx-3 mt-3 sm:mx-auto sm:w-[calc(100%-3rem)]"
    : "fixed inset-x-3 bottom-3 sm:bottom-5";

  if (!CONSENT_PROMPT_ROUTES.has(pathname) || consent !== null) return null;

  return (
    <aside
      dir="rtl"
      aria-labelledby="meta-consent-heading"
      aria-describedby="meta-consent-description"
      className={`${positionClasses} z-[80] max-h-[calc(100dvh-1.5rem)] max-w-3xl overflow-y-auto rounded-3xl border border-teal-100 bg-white p-0 shadow-[0_18px_60px_rgba(15,55,68,0.18)]`}
    >
      <div className="h-1.5 bg-gradient-to-l from-teal-600 via-emerald-400 to-sky-400" />
      <div className="bg-gradient-to-br from-white via-white to-teal-50/70 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-100">
            <ShieldCheck aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 id="meta-consent-heading" className="text-base font-bold text-slate-900 sm:text-lg">
                בחירת העדפות מדידה
              </h2>
              <span className="rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 ring-1 ring-inset ring-teal-100">
                הבחירה שלך
              </span>
            </div>
            <p id="meta-consent-description" className="mt-2 text-sm leading-6 text-slate-600">
              אפשר לבחור אם לאפשר ל‑Meta למדוד ביקורים בעמודים ציבוריים באמצעות נתוני דפדפן טכניים, דרך הדפדפן והשרת. הבחירה לא משפיעה על השימוש באתר או על ההרשמה, ופרטי טופס ומידע טיפולי לא נשלחים אליה.
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-col gap-3 border-t border-teal-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <Link
            to="/privacy"
            className="w-fit text-sm font-semibold text-teal-800 underline decoration-teal-300 underline-offset-4 hover:text-teal-950"
          >
            פרטים נוספים ושינוי הבחירה
          </Link>
          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:min-w-[288px]">
            <Button
              type="button"
              variant="outline"
              className={consentChoiceButtonClasses}
              onClick={() => choose("rejected", "banner", pathname)}
            >
              <CircleX aria-hidden="true" className="ms-1.5 h-4 w-4 text-slate-500" />
              לדחות מדידה
            </Button>
            <Button
              type="button"
              variant="outline"
              className={consentChoiceButtonClasses}
              onClick={() => choose("accepted", "banner", pathname)}
            >
              <CircleCheck aria-hidden="true" className="ms-1.5 h-4 w-4 text-teal-700" />
              לאשר מדידה
            </Button>
          </div>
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
            אפשר לאשר או לדחות מדידה של ביקורים והרשמות בעמודים הציבוריים באמצעות הדפדפן והשרת.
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
