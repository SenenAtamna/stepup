import React, { useEffect, useState } from "react";
import { Smartphone, X } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/button";
import {
  getPwaEnvironment,
  INSTALL_PROMPT_STATE_EVENT,
  isPwaInstallGuideOpen,
  PWA_INSTALL_BANNER_DISMISSED_KEY,
  PWA_INSTALL_COMPLETED_KEY,
  PWA_INSTALL_GUIDE_STATE_EVENT,
  requestPwaInstallGuide,
} from "@/lib/pwa-install";

function readFlag(key: string) {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string) {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // Storage is optional; local component state still applies this visit.
  }
}

export default function PwaInstallBanner() {
  const [environment, setEnvironment] = useState(getPwaEnvironment);
  const [dismissed, setDismissed] = useState(() => readFlag(PWA_INSTALL_BANNER_DISMISSED_KEY));
  const [installed, setInstalled] = useState(() => readFlag(PWA_INSTALL_COMPLETED_KEY));
  const [guideOpen, setGuideOpen] = useState(isPwaInstallGuideOpen);

  useEffect(() => {
    const onInstallState = () => setEnvironment(getPwaEnvironment());
    const onGuideState = (event: Event) => {
      const detail = (event as CustomEvent<{ open?: boolean }>).detail;
      setGuideOpen(detail?.open === true);
    };
    const onAppInstalled = () => {
      writeFlag(PWA_INSTALL_COMPLETED_KEY);
      writeFlag(PWA_INSTALL_BANNER_DISMISSED_KEY);
      setInstalled(true);
      setDismissed(true);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === PWA_INSTALL_BANNER_DISMISSED_KEY) setDismissed(event.newValue === "1");
      if (event.key === PWA_INSTALL_COMPLETED_KEY) setInstalled(event.newValue === "1");
    };

    window.addEventListener(INSTALL_PROMPT_STATE_EVENT, onInstallState);
    window.addEventListener(PWA_INSTALL_GUIDE_STATE_EVENT, onGuideState);
    window.addEventListener("appinstalled", onAppInstalled);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(INSTALL_PROMPT_STATE_EVENT, onInstallState);
      window.removeEventListener(PWA_INSTALL_GUIDE_STATE_EVENT, onGuideState);
      window.removeEventListener("appinstalled", onAppInstalled);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const eligible = environment.isMobileOrTablet && !environment.isStandalone;
  if (!eligible || dismissed || installed || guideOpen) return null;

  return (
    <section
      aria-label="שמירת StepUp במסך הבית"
      data-testid="pwa-install-banner"
      dir="rtl"
      className="flex items-center gap-2.5 rounded-2xl border border-[#146C64]/15 bg-gradient-to-l from-[#E6F4F1] via-white to-white px-3 py-2.5 shadow-sm"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#101729]">
        <BrandMark className="h-7 w-7" />
      </span>
      <p className="min-w-0 flex-1 text-[11px] font-medium leading-4 text-[#14324a] sm:text-xs">
        גישה בנגיעה אחת בין טיפולים — שמרי את StepUp כאפליקציה על מסך הבית
      </p>
      <Button
        type="button"
        size="sm"
        className="h-9 shrink-0 rounded-xl bg-[#146C64] px-3 text-xs font-bold text-white hover:bg-[#105950]"
        onClick={() => requestPwaInstallGuide()}
        data-testid="pwa-install-banner-open"
      >
        <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
        התקנה לנייד
      </Button>
      <button
        type="button"
        aria-label="סגירת הצעת ההתקנה"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#146C64]"
        onClick={() => {
          writeFlag(PWA_INSTALL_BANNER_DISMISSED_KEY);
          setDismissed(true);
        }}
        data-testid="pwa-install-banner-dismiss"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </section>
  );
}
