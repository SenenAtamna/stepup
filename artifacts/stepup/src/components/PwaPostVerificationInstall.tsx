import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PwaInstallGuide } from "@/components/PwaInstallGuide";
import {
  buildChromeIntentUrl,
  consumePostVerificationInstallGuide,
  getPostVerificationInstallEventDetail,
  getPwaEnvironment,
  hasDeferredInstallPrompt,
  INSTALL_PROMPT_STATE_EVENT,
  POST_VERIFICATION_INSTALL_EVENT,
  promptForPwaInstall,
} from "@/lib/pwa-install";

export default function PwaPostVerificationInstall() {
  const navigate = useNavigate();
  const [continueTo, setContinueTo] = useState<string | null>(null);
  const [canPromptInstall, setCanPromptInstall] = useState(hasDeferredInstallPrompt);
  const [copied, setCopied] = useState(false);
  const handledRef = useRef(false);
  const environment = getPwaEnvironment();

  useEffect(() => {
    const showGuide = (nextPath: string | null) => {
      if (handledRef.current || !nextPath) return;
      const current = getPwaEnvironment();
      if (!current.isMobileOrTablet || current.isStandalone) return;
      handledRef.current = true;
      setContinueTo(nextPath);
    };

    const pending = consumePostVerificationInstallGuide();
    if (pending) showGuide(pending.continueTo);

    const onPostVerification = (event: Event) => {
      const queued = consumePostVerificationInstallGuide();
      const detail = queued || getPostVerificationInstallEventDetail(event);
      showGuide(detail?.continueTo ?? null);
    };
    const onPromptState = () => setCanPromptInstall(hasDeferredInstallPrompt());

    window.addEventListener(POST_VERIFICATION_INSTALL_EVENT, onPostVerification);
    window.addEventListener(INSTALL_PROMPT_STATE_EVENT, onPromptState);
    return () => {
      window.removeEventListener(POST_VERIFICATION_INSTALL_EVENT, onPostVerification);
      window.removeEventListener(INSTALL_PROMPT_STATE_EVENT, onPromptState);
    };
  }, []);

  const copyLink = async () => {
    const link = window.location.origin;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = link;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copiedSuccessfully = document.execCommand("copy");
      textarea.remove();
      if (!copiedSuccessfully) throw new Error("העתקת הקישור נכשלה");
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  const openChrome = () => {
    window.location.assign(buildChromeIntentUrl(window.location.origin));
  };

  if (!continueTo || !environment.isMobileOrTablet || environment.isStandalone) return null;

  return (
    <PwaInstallGuide
      platform={environment.platform}
      isInAppBrowser={environment.isInAppBrowser}
      canPromptInstall={canPromptInstall}
      onInstall={async () => {
        await promptForPwaInstall();
      }}
      onOpenChrome={openChrome}
      onCopyLink={copyLink}
      copied={copied}
      onContinue={() => {
        setContinueTo(null);
        handledRef.current = false;
        navigate(continueTo, { replace: true });
      }}
    />
  );
}
