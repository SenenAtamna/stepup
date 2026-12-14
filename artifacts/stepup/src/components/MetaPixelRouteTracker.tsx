import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  captureMetaClickIdentifier,
  getMetaTrackingConsent,
  META_CONSENT_CHANGE_EVENT,
  syncMetaPixelForRoute,
  type MetaTrackingConsent,
} from "@/lib/meta-pixel";

export function MetaPixelRouteTracker({
  hostname,
}: {
  hostname?: string;
} = {}) {
  const { pathname, search } = useLocation();
  const [consent, setConsent] = useState<MetaTrackingConsent>(
    getMetaTrackingConsent,
  );

  useEffect(() => {
    const refreshConsent = () => setConsent(getMetaTrackingConsent());
    window.addEventListener(META_CONSENT_CHANGE_EVENT, refreshConsent);
    window.addEventListener("storage", refreshConsent);

    return () => {
      window.removeEventListener(META_CONSENT_CHANGE_EVENT, refreshConsent);
      window.removeEventListener("storage", refreshConsent);
    };
  }, []);

  useEffect(() => {
    captureMetaClickIdentifier(search, pathname, hostname);
    syncMetaPixelForRoute(pathname, consent, hostname);
  }, [pathname, search, consent, hostname]);

  return null;
}
