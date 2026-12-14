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

const CONSENT_PROMPT_ROUTES = new Set(["/", "/join", "/pricing"]);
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

export function MarketingTrackingConsentBanner({
  onVisibilityChange,
  placement = "fixed",
}: {
  onVisibilityChange?: (visible: boolean) => void;
  placement?: "fixed" | "flow" | "join";
} = {}) {
  const { pathname } = useLocation();
  const { consent: metaConsent, choose: chooseMeta } = useMetaConsentChoice();
  const { consent: googleAdsConsent, choose: chooseGoogleAds } = useGoogleAdsConsentChoice();
  const isVisible =
    CONSENT_PROMPT_ROUTES.has(pathname) &&
    (metaConsent === null || googleAdsConsent === null);

  useEffect(() => {
    onVisibilityChange?.(isVisible);
  }, [isVisible, onVisibilityChange]);

  if (!isVisible) return null;

  const chooseBoth = (value: Exclude<ConsentValue, null>) => {
    chooseMeta(value, "banner", pathname);
    chooseGoogleAds(value);
  };

  return (
    <aside
      dir="rtl"
      data-testid="marketing-consent-banner"
      aria-labelledby="marketing-consent-heading"
      aria-describedby="marketing-consent-description"
      className={`${placement === "flow"
        ? "relative w-full"
        : placement === "join"
          ? "fixed inset-x-2 bottom-[calc(env(safe-area-inset-bottom,0px)+0.5rem)] max-h-[calc(100dvh-1rem)] sm:relative sm:inset-auto sm:w-full sm:max-h-none"
          : "fixed inset-x-3 bottom-3 max-h-[calc(100dvh-1.5rem)] sm:bottom-5"} z-[80] mx-auto max-w-3xl overflow-y-auto rounded-3xl border border-teal-100 bg-white p-0 shadow-[0_18px_60px_rgba(15,55,68,0.18)]`}
      style={placement === "flow" || placement === "join" ? undefined : {
        bottom: "calc(env(safe-area-inset-bottom, 0px) + 0.75rem)",
        maxHeight:
          "calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 1.5rem)",
      }}
    >
      <div className="h-1.5 bg-gradient-to-l from-teal-600 via-emerald-400 to-sky-400" />
      <div className={`bg-gradient-to-br from-white via-white to-teal-50/70 ${
        placement === "join" ? "p-2.5 sm:p-5" : "p-3 sm:p-5"
      }`}>
        <div className="flex items-start gap-3">
          <span className={`mt-0.5 h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-100 ${
            placement === "join" ? "hidden sm:flex" : "flex"
          }`}>
            <ShieldCheck aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 id="marketing-consent-heading" className={`font-bold text-slate-900 ${
                placement === "join" ? "text-xs sm:text-lg" : "text-base sm:text-lg"
              }`}>
                בחירת מדידה ושיווק
              </h2>
              <span className="hidden rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 ring-1 ring-inset ring-teal-100 sm:inline-flex">
                הבחירה שלך
              </span>
            </div>
            <p id="marketing-consent-description" className={`text-slate-600 ${
              placement === "join"
                ? "mt-0 text-[11px] leading-4 sm:mt-2 sm:text-sm sm:leading-5"
                : "mt-1 text-xs leading-5 sm:mt-2 sm:text-sm"
            }`}>
              המדידה פועלת בעמודי השיווק וההרשמה בלבד — לא בתיקי מטופלים.
            </p>
          </div>
        </div>
        <div className={`flex flex-col gap-2 ${
          placement === "join"
            ? "mt-2 border-0 pt-0 sm:mt-4 sm:gap-3 sm:border-t sm:border-teal-100 sm:pt-3"
            : "mt-3 border-t border-teal-100 pt-2 sm:mt-4 sm:gap-3 sm:pt-3"
        }`}>
          <Link
            to="/privacy"
            className={`w-fit text-sm font-semibold text-teal-800 underline decoration-teal-300 underline-offset-4 hover:text-teal-950 ${
              placement === "join" ? "hidden sm:inline-block" : ""
            }`}
          >
            פרטים נוספים ושינוי הבחירה
          </Link>
          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:min-w-[320px]">
            <Button
              type="button"
              data-testid="button-consent-essential-only"
              variant="outline"
              className={`${consentChoiceButtonClasses} ${
                placement === "join" ? "h-9 px-2 text-[11px] sm:h-11 sm:px-3 sm:text-sm" : ""
              }`}
              onClick={() => chooseBoth("rejected")}
            >
              <CircleX aria-hidden="true" className="ms-1.5 h-4 w-4 text-slate-500" />
              רק הכרחיות
            </Button>
            <Button
              type="button"
              data-testid="button-consent-accept"
              variant="outline"
              className={`${consentChoiceButtonClasses} ${
                placement === "join" ? "h-9 px-2 text-[11px] sm:h-11 sm:px-3 sm:text-sm" : ""
              }`}
              onClick={() => chooseBoth("accepted")}
            >
              <CircleCheck aria-hidden="true" className="ms-1.5 h-4 w-4 text-teal-700" />
              אישור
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
      : "המדידה פועלת כברירת מחדל בעמודים הציבוריים";

  return (
    <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-semibold text-slate-900">{status}</p>
          <p className="mt-1 text-xs leading-5 text-slate-600 sm:text-sm">
            אפשר לכבות את מדידת הביקורים וההרשמות בעמודים הציבוריים באמצעות הדפדפן והשרת.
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
