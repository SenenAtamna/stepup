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
import {
  getGoogleAdsTrackingConsent,
  GOOGLE_ADS_CONSENT_CHANGE_EVENT,
  setGoogleAdsTrackingConsent,
  type GoogleAdsTrackingConsent,
} from "@/lib/google-ads";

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

function useGoogleAdsConsentChoice() {
  const [consent, setConsent] = useState<GoogleAdsTrackingConsent>(
    getGoogleAdsTrackingConsent,
  );

  useEffect(() => {
    const refresh = () => setConsent(getGoogleAdsTrackingConsent());
    window.addEventListener(GOOGLE_ADS_CONSENT_CHANGE_EVENT, refresh);
    window.addEventListener("storage", refresh);

    return () => {
      window.removeEventListener(GOOGLE_ADS_CONSENT_CHANGE_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const choose = (value: Exclude<GoogleAdsTrackingConsent, null>) => {
    setGoogleAdsTrackingConsent(value);
    setConsent(value);
  };

  return { consent, choose };
}

export function MetaTrackingConsentBanner() {
  const { pathname } = useLocation();
  const { consent: metaConsent, choose: chooseMeta } = useMetaConsentChoice();
  const { consent: googleAdsConsent, choose: chooseGoogleAds } = useGoogleAdsConsentChoice();
  const positionClasses = pathname === "/join"
    ? "relative mx-3 mt-3 sm:mx-auto sm:w-[calc(100%-3rem)]"
    : "fixed inset-x-3 bottom-3 sm:bottom-5";

  if (
    !CONSENT_PROMPT_ROUTES.has(pathname) ||
    (metaConsent !== null && googleAdsConsent !== null)
  ) return null;

  return (
    <aside
      dir="rtl"
      aria-labelledby="tracking-consent-heading"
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
              <h2 id="tracking-consent-heading" className="text-base font-bold text-slate-900 sm:text-lg">
                בחירת העדפות מדידה
              </h2>
              <span className="rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 ring-1 ring-inset ring-teal-100">
                הבחירה שלך
              </span>
            </div>
            {metaConsent === null && (
              <div className="mt-2">
                <h3 className="text-sm font-semibold text-slate-800">מדידה של Meta</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  אפשר לאפשר ל‑Meta למדוד ביקורים בעמודים ציבוריים. פרטי טופס ומידע טיפולי אינם נשלחים.
                </p>
              </div>
            )}
            {googleAdsConsent === null && (
              <div className="mt-3">
                <h3 className="text-sm font-semibold text-slate-800">מדידה של Google Ads</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  אפשר לאפשר מדידת צפיות וכתובת עמוד ציבורי בדף הבית, בהצטרפות ובמחירים. בלי פרטי טופס, זהות או מידע טיפולי.
                </p>
              </div>
            )}
          </div>
        </div>
        <div className="mt-4 flex flex-col gap-3 border-t border-teal-100 pt-3">
          <Link
            to="/privacy"
            className="w-fit text-sm font-semibold text-teal-800 underline decoration-teal-300 underline-offset-4 hover:text-teal-950"
          >
            פרטים נוספים ושינוי הבחירה
          </Link>
          {metaConsent === null && (
            <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:min-w-[288px]">
              <Button
                type="button"
                variant="outline"
                className={consentChoiceButtonClasses}
                onClick={() => chooseMeta("rejected", "banner", pathname)}
              >
                <CircleX aria-hidden="true" className="ms-1.5 h-4 w-4 text-slate-500" />
                לדחות מדידת Meta
              </Button>
              <Button
                type="button"
                variant="outline"
                className={consentChoiceButtonClasses}
                onClick={() => chooseMeta("accepted", "banner", pathname)}
              >
                <CircleCheck aria-hidden="true" className="ms-1.5 h-4 w-4 text-teal-700" />
                לאשר מדידת Meta
              </Button>
            </div>
          )}
          {googleAdsConsent === null && (
            <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:min-w-[288px]">
              <Button
                type="button"
                variant="outline"
                className={consentChoiceButtonClasses}
                onClick={() => chooseGoogleAds("rejected")}
              >
                <CircleX aria-hidden="true" className="ms-1.5 h-4 w-4 text-slate-500" />
                לדחות Google Ads
              </Button>
              <Button
                type="button"
                variant="outline"
                className={consentChoiceButtonClasses}
                onClick={() => chooseGoogleAds("accepted")}
              >
                <CircleCheck aria-hidden="true" className="ms-1.5 h-4 w-4 text-teal-700" />
                לאשר Google Ads
              </Button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

export function GoogleAdsTrackingConsentBanner() {
  const { pathname } = useLocation();
  const { consent, choose } = useGoogleAdsConsentChoice();
  const positionClasses = pathname === "/join"
    ? "relative mx-3 mt-3 sm:mx-auto sm:w-[calc(100%-3rem)]"
    : "fixed inset-x-3 bottom-3 sm:bottom-5";

  if (!CONSENT_PROMPT_ROUTES.has(pathname) || consent !== null) return null;

  return (
    <aside
      dir="rtl"
      aria-labelledby="google-ads-consent-heading"
      aria-describedby="google-ads-consent-description"
      className={`${positionClasses} z-[80] max-h-[calc(100dvh-1.5rem)] max-w-3xl overflow-y-auto rounded-3xl border border-teal-100 bg-white p-0 shadow-[0_18px_60px_rgba(15,55,68,0.18)]`}
    >
      <div className="h-1.5 bg-gradient-to-l from-teal-600 via-emerald-400 to-sky-400" />
      <div className="bg-gradient-to-br from-white via-white to-teal-50/70 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-100">
            <ShieldCheck aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="google-ads-consent-heading" className="text-base font-bold text-slate-900 sm:text-lg">
              בחירת מדידת Google Ads
            </h2>
            <p id="google-ads-consent-description" className="mt-2 text-sm leading-6 text-slate-600">
              רק לאחר אישור נמדדות צפיות וכתובת עמוד הבית, ההצטרפות והמחירים. לא נשלחים פרטי טופס, זהות או מידע טיפולי. הבחירה נפרדת מהעדפות אחרות.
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
              onClick={() => choose("rejected")}
            >
              <CircleX aria-hidden="true" className="ms-1.5 h-4 w-4 text-slate-500" />
              לדחות Google Ads
            </Button>
            <Button
              type="button"
              variant="outline"
              className={consentChoiceButtonClasses}
              onClick={() => choose("accepted")}
            >
              <CircleCheck aria-hidden="true" className="ms-1.5 h-4 w-4 text-teal-700" />
              לאשר Google Ads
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
            aria-label="לכבות מדידת Meta"
            aria-pressed={consent === "rejected"}
            onClick={() => choose("rejected", "privacy_center", pathname)}
          >
            לכבות
          </Button>
          <Button
            type="button"
            variant={consent === "accepted" ? "default" : "outline"}
            className="h-9 rounded-xl px-3 text-xs sm:text-sm"
            aria-label="לאפשר מדידת Meta"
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

export function GoogleAdsTrackingPreferences() {
  const { consent, choose } = useGoogleAdsConsentChoice();
  const status = consent === "accepted"
    ? "מדידת Google Ads מאושרת"
    : consent === "rejected"
      ? "מדידת Google Ads נדחתה"
      : "עדיין לא נבחרה העדפה ל-Google Ads";

  return (
    <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-semibold text-slate-900">{status}</p>
          <p className="mt-1 text-xs leading-5 text-slate-600 sm:text-sm">
            המדידה כוללת צפיות וכתובת של דף הבית, ההצטרפות או המחירים, ללא פרמטרים מהכתובת.
            לא נשלחים פרטי טופס, זהות או מידע טיפולי.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            type="button"
            variant={consent === "rejected" ? "default" : "outline"}
            className="h-9 rounded-xl px-3 text-xs sm:text-sm"
            aria-label="לכבות Google Ads"
            aria-pressed={consent === "rejected"}
            onClick={() => choose("rejected")}
          >
            לכבות
          </Button>
          <Button
            type="button"
            variant={consent === "accepted" ? "default" : "outline"}
            className="h-9 rounded-xl px-3 text-xs sm:text-sm"
            aria-label="לאפשר Google Ads"
            aria-pressed={consent === "accepted"}
            onClick={() => choose("accepted")}
          >
            לאפשר
          </Button>
        </div>
      </div>
    </div>
  );
}
