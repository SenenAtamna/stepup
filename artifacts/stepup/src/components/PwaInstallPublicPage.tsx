import React, { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "@/components/AuthProvider";
import { PwaInstallGuide } from "@/components/PwaInstallGuide";
import {
  buildChromeIntentUrl,
  getPwaEnvironment,
  hasDeferredInstallPrompt,
  INSTALL_PROMPT_STATE_EVENT,
  promptForPwaInstall,
} from "@/lib/pwa-install";
import PageLoader from "@/components/PageLoader";

export default function PwaInstallPublicPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [copied, setCopied] = useState(false);
  const [canPromptInstall, setCanPromptInstall] = useState(hasDeferredInstallPrompt);
  const copyResetTimer = useRef<number | null>(null);
  const environment = getPwaEnvironment();

  useEffect(() => {
    const updatePromptAvailability = () => setCanPromptInstall(hasDeferredInstallPrompt());
    window.addEventListener(INSTALL_PROMPT_STATE_EVENT, updatePromptAvailability);
    return () => {
      window.removeEventListener(INSTALL_PROMPT_STATE_EVENT, updatePromptAvailability);
      if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
    };
  }, []);

  const copyInstallLink = useCallback(async () => {
    const installUrl = `${window.location.origin}/install`;
    try {
      await navigator.clipboard.writeText(installUrl);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = installUrl;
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
    if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
    copyResetTimer.current = window.setTimeout(() => setCopied(false), 2200);
  }, []);

  if (environment.isStandalone) {
    if (loading) return <PageLoader />;
    return <Navigate to={user ? "/dashboard" : "/"} replace />;
  }

  return (
    <PwaInstallGuide
      platform={environment.platform === "android" ? "android" : "ios"}
      entry="existing-user"
      isInAppBrowser={false}
      canPromptInstall={canPromptInstall}
      onInstall={async () => {
        await promptForPwaInstall();
      }}
      onOpenChrome={() => window.location.assign(buildChromeIntentUrl(window.location.origin))}
      onContinue={() => navigate("/dashboard", { replace: true })}
      onCopyLink={copyInstallLink}
      copied={copied}
      presentation="public-page"
      isAuthenticated={Boolean(user)}
    />
  );
}
