import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  getGoogleAdsTrackingConsent,
  GOOGLE_ADS_CONSENT_CHANGE_EVENT,
  syncGoogleAdsForRoute,
  type GoogleAdsTrackingConsent,
} from "@/lib/google-ads";

export function GoogleAdsRouteTracker() {
  const { pathname } = useLocation();
  const [consent, setConsent] = useState<GoogleAdsTrackingConsent>(
    getGoogleAdsTrackingConsent,
  );

  useEffect(() => {
    const refreshConsent = () => setConsent(getGoogleAdsTrackingConsent());
    window.addEventListener(GOOGLE_ADS_CONSENT_CHANGE_EVENT, refreshConsent);
    window.addEventListener("storage", refreshConsent);

    return () => {
      window.removeEventListener(GOOGLE_ADS_CONSENT_CHANGE_EVENT, refreshConsent);
      window.removeEventListener("storage", refreshConsent);
    };
  }, []);

  useEffect(() => {
    syncGoogleAdsForRoute(pathname, consent);
  }, [pathname, consent]);

  return null;
}
