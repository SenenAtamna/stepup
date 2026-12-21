export type PwaPlatform = "ios" | "android" | "desktop";

export type PwaEnvironment = {
  isStandalone: boolean;
  isMobileOrTablet: boolean;
  platform: PwaPlatform;
  isInAppBrowser: boolean;
};

export type PwaEnvironmentInput = {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  displayModeStandalone: boolean;
  navigatorStandalone: boolean;
};

export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export const POST_VERIFICATION_INSTALL_EVENT = "stepup:pwa-post-verification";
export const INSTALL_PROMPT_STATE_EVENT = "stepup:pwa-install-prompt-state";
export const OPEN_PWA_INSTALL_GUIDE_EVENT = "stepup:pwa-open-install-guide";
export const PWA_INSTALL_GUIDE_STATE_EVENT = "stepup:pwa-install-guide-state";
export const PWA_INSTALL_BANNER_DISMISSED_KEY = "stepup_pwa_banner_dismissed_v1";
export const PWA_INSTALL_COMPLETED_KEY = "stepup_pwa_install_completed_v1";
export const PWA_APP_INSTALLED_EVENT = "stepup:pwa-appinstalled";
export const PWA_APP_INSTALLED_PENDING_KEY = "stepup:pwa-appinstalled-pending-v1";
const POST_VERIFICATION_INSTALL_KEY = "stepup:pwa-install-after-verification";
const EXISTING_INSTALL_PENDING_KEY = "stepup:pwa-install-existing-user-pending";

type PostVerificationInstallDetail = { continueTo: string };

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let pendingExistingInstall: string | null = null;
let pwaInstallGuideOpen = false;

export function detectPwaEnvironment(input: PwaEnvironmentInput): PwaEnvironment {
  const userAgent = input.userAgent.toLowerCase();
  const platform = input.platform.toLowerCase();
  const isIos =
    /iphone|ipad|ipod/u.test(userAgent) ||
    ((platform === "macintosh" || platform === "macintel") && input.maxTouchPoints > 1);
  const isAndroid = /android/u.test(userAgent);
  const detectedPlatform: PwaPlatform = isIos ? "ios" : isAndroid ? "android" : "desktop";
  const isStandalone = input.displayModeStandalone || input.navigatorStandalone;
  const isInAppBrowser =
    /fban|fbav|instagram/u.test(userAgent) ||
    (isIos && /\bgsa(?:\/|$)/u.test(userAgent));

  return {
    isStandalone,
    isMobileOrTablet: isIos || isAndroid,
    platform: detectedPlatform,
    isInAppBrowser,
  };
}

export function getPwaEnvironment(): PwaEnvironment {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      isStandalone: false,
      isMobileOrTablet: false,
      platform: "desktop",
      isInAppBrowser: false,
    };
  }

  return detectPwaEnvironment({
    userAgent: navigator.userAgent || "",
    platform: navigator.platform || "",
    maxTouchPoints: navigator.maxTouchPoints || 0,
    displayModeStandalone: window.matchMedia?.("(display-mode: standalone)").matches === true,
    navigatorStandalone: (navigator as Navigator & { standalone?: boolean }).standalone === true,
  });
}

export function buildChromeIntentUrl(origin: string) {
  const url = new URL("/", origin);
  const fallback = encodeURIComponent(url.toString());
  return (
    `intent://${url.host}${url.pathname}#Intent;scheme=${url.protocol.replace(":", "")};` +
    `package=com.android.chrome;S.browser_fallback_url=${fallback};end`
  );
}

function emitInstallPromptState(target: Window) {
  target.dispatchEvent(new Event(INSTALL_PROMPT_STATE_EVENT));
}

export function installPwaInstallListeners(target: Window = window) {
  const onBeforeInstallPrompt = (event: Event) => {
    const promptEvent = event as BeforeInstallPromptEvent;
    if (typeof promptEvent.prompt !== "function") return;
    promptEvent.preventDefault();
    deferredInstallPrompt = promptEvent;
    emitInstallPromptState(target);
  };
  const onAppInstalled = () => {
    deferredInstallPrompt = null;
    const platform = getPwaEnvironment().platform;
    try {
      target.localStorage.setItem(
        PWA_APP_INSTALLED_PENDING_KEY,
        JSON.stringify({ platform, recordedAt: Date.now() }),
      );
    } catch {
      // Storage may be unavailable; the active page can still report this event.
    }
    target.dispatchEvent(
      new CustomEvent<{ platform: PwaPlatform }>(PWA_APP_INSTALLED_EVENT, {
        detail: { platform },
      }),
    );
    emitInstallPromptState(target);
  };

  target.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
  target.addEventListener("appinstalled", onAppInstalled);

  return () => {
    target.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    target.removeEventListener("appinstalled", onAppInstalled);
  };
}

export function hasDeferredInstallPrompt() {
  return deferredInstallPrompt !== null;
}

export async function promptForPwaInstall() {
  const promptEvent = deferredInstallPrompt;
  if (!promptEvent) return null;

  deferredInstallPrompt = null;
  emitInstallPromptState(window);
  await promptEvent.prompt();
  const choice = await promptEvent.userChoice;
  return choice;
}

function safeContinuePath(path: string) {
  return path.startsWith("/") && !path.startsWith("//") ? path : "/dashboard";
}

export function buildPwaInstallContinuePath(pathname: string, search: string, hash: string) {
  const params = new URLSearchParams(search);
  params.delete("install");
  const cleanSearch = params.toString();
  return safeContinuePath(`${pathname}${cleanSearch ? `?${cleanSearch}` : ""}${hash}`);
}

export function cleanPwaInstallQueryFromUrl(target: Window = window) {
  const url = new URL(target.location.href);
  if (url.searchParams.get("install") !== "1") return false;
  url.searchParams.delete("install");
  const nextUrl = `${url.pathname}${url.search}${url.hash}`;
  target.history.replaceState(target.history.state, "", nextUrl);
  return true;
}

export function queueExistingUserPwaInstall(continueTo: string, target: Window = window) {
  const safePath = safeContinuePath(continueTo);
  pendingExistingInstall = safePath;
  try {
    target.sessionStorage.setItem(EXISTING_INSTALL_PENDING_KEY, JSON.stringify({ continueTo: safePath }));
  } catch {
    // The in-memory value still survives navigation within this tab.
  }
}

export function consumeExistingUserPwaInstall(target: Window = window) {
  if (pendingExistingInstall) {
    const continueTo = pendingExistingInstall;
    pendingExistingInstall = null;
    try {
      target.sessionStorage.removeItem(EXISTING_INSTALL_PENDING_KEY);
    } catch {
      // The in-memory request has already been consumed.
    }
    return { continueTo };
  }
  try {
    const stored = target.sessionStorage.getItem(EXISTING_INSTALL_PENDING_KEY);
    if (!stored) return null;
    target.sessionStorage.removeItem(EXISTING_INSTALL_PENDING_KEY);
    const parsed: unknown = JSON.parse(stored);
    if (
      parsed &&
      typeof parsed === "object" &&
      "continueTo" in parsed &&
      typeof parsed.continueTo === "string"
    ) {
      return { continueTo: safeContinuePath(parsed.continueTo) };
    }
  } catch {
    try {
      target.sessionStorage.removeItem(EXISTING_INSTALL_PENDING_KEY);
    } catch {
      // There is no persisted state left to consume.
    }
  }
  return null;
}

export function clearExistingUserPwaInstall(target: Window = window) {
  pendingExistingInstall = null;
  try {
    target.sessionStorage.removeItem(EXISTING_INSTALL_PENDING_KEY);
  } catch {
    // Session storage is optional.
  }
}

export function requestPwaInstallGuide(target: Window = window) {
  target.dispatchEvent(new Event(OPEN_PWA_INSTALL_GUIDE_EVENT));
}

export function announcePwaInstallGuideState(open: boolean, target: Window = window) {
  pwaInstallGuideOpen = open;
  target.dispatchEvent(
    new CustomEvent<{ open: boolean }>(PWA_INSTALL_GUIDE_STATE_EVENT, { detail: { open } }),
  );
}

export function isPwaInstallGuideOpen() {
  return pwaInstallGuideOpen;
}

export function queuePostVerificationInstallGuide(
  continueTo: string,
  environment: PwaEnvironment = getPwaEnvironment(),
  target: Window = window,
) {
  if (!environment.isMobileOrTablet || environment.isStandalone) return false;

  const detail: PostVerificationInstallDetail = {
    continueTo: safeContinuePath(continueTo),
  };
  try {
    target.sessionStorage.setItem(POST_VERIFICATION_INSTALL_KEY, JSON.stringify(detail));
  } catch {
    // The in-memory event still displays the guide when session storage is blocked.
  }
  target.dispatchEvent(
    new CustomEvent<PostVerificationInstallDetail>(POST_VERIFICATION_INSTALL_EVENT, { detail }),
  );
  return true;
}

export function consumePostVerificationInstallGuide(target: Window = window) {
  try {
    const stored = target.sessionStorage.getItem(POST_VERIFICATION_INSTALL_KEY);
    if (!stored) return null;
    target.sessionStorage.removeItem(POST_VERIFICATION_INSTALL_KEY);
    const parsed: unknown = JSON.parse(stored);
    if (
      parsed &&
      typeof parsed === "object" &&
      "continueTo" in parsed &&
      typeof parsed.continueTo === "string"
    ) {
      return { continueTo: safeContinuePath(parsed.continueTo) };
    }
  } catch {
    try {
      target.sessionStorage.removeItem(POST_VERIFICATION_INSTALL_KEY);
    } catch {
      // Storage is unavailable; there is no persisted state left to consume.
    }
  }
  return null;
}

export function getPostVerificationInstallEventDetail(event: Event) {
  const detail = (event as CustomEvent<Partial<PostVerificationInstallDetail>>).detail;
  if (!detail || typeof detail.continueTo !== "string") return null;
  return { continueTo: safeContinuePath(detail.continueTo) };
}
