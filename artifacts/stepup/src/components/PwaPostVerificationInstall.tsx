import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { PwaInstallGuide } from "@/components/PwaInstallGuide";
import { useAuth } from "@/components/AuthProvider";
import {
  announcePwaInstallGuideState,
  buildPwaInstallContinuePath,
  buildChromeIntentUrl,
  clearExistingUserPwaInstall,
  cleanPwaInstallQueryFromUrl,
  consumeExistingUserPwaInstall,
  consumePostVerificationInstallGuide,
  getPostVerificationInstallEventDetail,
  getPwaEnvironment,
  hasDeferredInstallPrompt,
  INSTALL_PROMPT_STATE_EVENT,
  OPEN_PWA_INSTALL_GUIDE_EVENT,
  POST_VERIFICATION_INSTALL_EVENT,
  promptForPwaInstall,
  queueExistingUserPwaInstall,
} from "@/lib/pwa-install";

export default function PwaPostVerificationInstall() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading } = useAuth();
  const [continueTo, setContinueTo] = useState<string | null>(null);
  const [guideEntry, setGuideEntry] = useState<"post-verification" | "existing-user">("post-verification");
  const [canPromptInstall, setCanPromptInstall] = useState(hasDeferredInstallPrompt);
  const [copied, setCopied] = useState(false);
  const handledRef = useRef(false);
  const processedInstallLocationRef = useRef<string | null>(null);
  const environment = getPwaEnvironment();

  const showGuide = useCallback((nextPath: string | null, entry: "post-verification" | "existing-user") => {
    if (handledRef.current || !nextPath) return false;
    const current = getPwaEnvironment();
    if (!current.isMobileOrTablet || current.isStandalone) return false;
    handledRef.current = true;
    setGuideEntry(entry);
    setContinueTo(nextPath);
    return true;
  }, []);

  useEffect(() => {
    const pending = consumePostVerificationInstallGuide();
    if (pending) showGuide(pending.continueTo, "post-verification");

    const onPostVerification = (event: Event) => {
      const queued = consumePostVerificationInstallGuide();
      const detail = queued || getPostVerificationInstallEventDetail(event);
      showGuide(detail?.continueTo ?? null, "post-verification");
    };
    const onOpenExistingGuide = () => {
      showGuide(
        buildPwaInstallContinuePath(location.pathname, location.search, location.hash),
        "existing-user",
      );
    };
    const onPromptState = () => setCanPromptInstall(hasDeferredInstallPrompt());

    window.addEventListener(POST_VERIFICATION_INSTALL_EVENT, onPostVerification);
    window.addEventListener(OPEN_PWA_INSTALL_GUIDE_EVENT, onOpenExistingGuide);
    window.addEventListener(INSTALL_PROMPT_STATE_EVENT, onPromptState);
    return () => {
      window.removeEventListener(POST_VERIFICATION_INSTALL_EVENT, onPostVerification);
      window.removeEventListener(OPEN_PWA_INSTALL_GUIDE_EVENT, onOpenExistingGuide);
      window.removeEventListener(INSTALL_PROMPT_STATE_EVENT, onPromptState);
    };
  }, [location.hash, location.pathname, location.search, showGuide]);

  useEffect(() => {
    announcePwaInstallGuideState(Boolean(continueTo));
  }, [continueTo]);

  useEffect(() => {
    if (location.pathname === "/join") return;
    const requested = new URLSearchParams(location.search).get("install") === "1";
    if (location.pathname === "/" && requested) return;
    if (requested && processedInstallLocationRef.current !== location.key) {
      processedInstallLocationRef.current = location.key;
      const current = getPwaEnvironment();
      const nextPath = buildPwaInstallContinuePath(location.pathname, location.search, location.hash);
      cleanPwaInstallQueryFromUrl();
      if (current.isMobileOrTablet && !current.isStandalone) {
        queueExistingUserPwaInstall(nextPath);
      } else {
        clearExistingUserPwaInstall();
      }
    }

    if (loading || !user || location.pathname === "/auth" || continueTo) return;
    const pending = consumeExistingUserPwaInstall();
    if (pending) showGuide(pending.continueTo, "existing-user");
  }, [
    continueTo,
    loading,
    location.hash,
    location.key,
    location.pathname,
    location.search,
    showGuide,
    user,
  ]);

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
      entry={guideEntry}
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
