import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDownToLine, ArrowLeft, Check, Copy, ExternalLink, Smartphone } from "lucide-react";
import { BrandMark, STEPUP_LOGO_SRC, StepUpWordmark } from "./BrandMark";
import { Button } from "./ui/button";
import "./PwaInstallGuide.css";

export type PwaInstallGuideProps = {
  platform: "ios" | "android" | "desktop";
  entry?: "post-verification" | "existing-user";
  isInAppBrowser: boolean;
  canPromptInstall: boolean;
  onInstall: () => Promise<void>;
  onOpenChrome: () => void;
  onContinue: () => void;
  onCopyLink: () => Promise<void>;
  copied: boolean;
};

const iosSteps = [
  { label: "פותחים שיתוף או תפריט Safari" },
  { label: "בוחרים הוספה למסך הבית" },
  { label: "מקישים על הוספה" },
] as const;
const androidSteps = [
  { label: "פותחים את תפריט Chrome" },
  { label: "בוחרים הוספה למסך הבית" },
  { label: "מאשרים את ההתקנה" },
] as const;

export function PwaInstallGuide({
  platform,
  entry = "post-verification",
  isInAppBrowser,
  canPromptInstall,
  onInstall,
  onOpenChrome,
  onContinue,
  onCopyLink,
  copied,
}: PwaInstallGuideProps) {
  const [activeStep, setActiveStep] = useState(0);
  const [installing, setInstalling] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onContinueRef = useRef(onContinue);
  onContinueRef.current = onContinue;
  const isExistingUser = entry === "existing-user";
  const showMiniPlayer = !isInAppBrowser && (
    platform === "ios" || (platform === "android" && !canPromptInstall)
  );
  const miniSteps = platform === "ios" ? iosSteps : androidSteps;

  useEffect(() => {
    if (!showMiniPlayer || typeof window === "undefined") return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (reduceMotion?.matches) return;
    const timer = window.setInterval(() => setActiveStep((step) => (step + 1) % 3), 2000);
    return () => window.clearInterval(timer);
  }, [showMiniPlayer]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onContinueRef.current();
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) {
        event.preventDefault();
        dialogRef.current?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  const install = async () => {
    setInstalling(true);
    try {
      await onInstall();
    } finally {
      setInstalling(false);
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="stepup-install-overlay"
      data-testid="pwa-install-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) onContinue();
      }}
    >
      <div
        ref={dialogRef}
        dir="rtl"
        className="stepup-install-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="stepup-install-title"
        aria-describedby="stepup-install-description"
        tabIndex={-1}
        data-testid="pwa-install-guide"
      >
        <div className="stepup-install-shell">
          <header className="stepup-guide-brand">
            <span className="stepup-guide-mark"><BrandMark className="stepup-guide-heart" /></span>
            <StepUpWordmark className="stepup-guide-wordmark" />
            {!isExistingUser && (
              <span className="stepup-verified" data-testid="install-verified-status">
                <Check size={15} strokeWidth={2.5} /> החשבון אומת
              </span>
            )}
            <button
              ref={closeButtonRef}
              type="button"
              aria-label="סגירה"
              className="stepup-guide-close"
              onClick={onContinue}
              data-testid="close-install-guide"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </header>

          <div className="stepup-guide-scroll" data-testid="install-guide-scroll">
            <div className="stepup-guide-layout">
            <section className="stepup-guide-copy">
              <div className="stepup-kicker">
                <span className="stepup-kicker-dot" /> {isExistingUser ? "גישה מהירה לעבודה" : "עוד רגע מתחילות"}
              </div>
              <div className="stepup-guide-heading">
                <h1 id="stepup-install-title">
                  {isExistingUser
                    ? "שמרי את StepUp במסך הבית"
                    : "החשבון אומת בהצלחה — הוסיפי את StepUp למסך הבית"}
                </h1>
                <p id="stepup-install-description">
                  גישה מהירה ללוח העבודה, בדיוק בין טיפול לטיפול.
                </p>
              </div>

              {isInAppBrowser ? (
                <div className="stepup-guidance-card" data-testid="in-app-browser-guidance">
                  <div className="stepup-guidance-icon"><ExternalLink size={19} /></div>
                  <div>
                    <h2>כדי להוסיף את StepUp, פתחי את הקישור בדפדפן</h2>
                    <p>{platform === "ios" ? "פתחי את הקישור ב-Safari, ואז הוסיפי את StepUp למסך הבית." : "פתחי את הקישור ב-Chrome, ואז בחרי באפשרות ההתקנה."}</p>
                  </div>
                  {platform === "ios" && (
                    <Button className="stepup-copy-button" variant="outline" onClick={() => void onCopyLink()} data-testid="copy-install-link">
                      {copied ? <Check /> : <Copy />}
                      {copied ? "הקישור הועתק" : "העתקת קישור לפתיחה ב-Safari"}
                    </Button>
                  )}
                  {platform === "android" && (
                    <Button className="stepup-install-button" onClick={onOpenChrome} data-testid="open-in-chrome">
                      <ExternalLink size={18} /> פתיחה ב-Chrome
                    </Button>
                  )}
                  {copied && platform === "ios" && (
                    <span role="status" className="stepup-copy-status" data-testid="install-link-copied">
                      הקישור הועתק
                    </span>
                  )}
                </div>
              ) : platform === "android" ? (
                canPromptInstall ? (
                  <div className="stepup-android-one-tap" data-testid="android-install-guidance">
                    <div className="stepup-android-install-identity">
                      <BrandMark className="stepup-android-app-icon" />
                      <div>
                        <h2>StepUp מוכנה להתקנה</h2>
                        <p>הוסיפי את האפליקציה למסך הבית בלחיצה אחת.</p>
                      </div>
                    </div>
                    <Button className="stepup-install-button" onClick={() => void install()} disabled={installing} data-testid="android-install">
                      <ArrowDownToLine size={18} />
                      {installing ? "מתקינה…" : "התקנת האפליקציה בלחיצה אחת"}
                    </Button>
                  </div>
                ) : null
              ) : platform === "ios" ? (
                <div className="stepup-ios-note" data-testid="ios-first-launch-note">
                  <span className="stepup-note-check"><Check size={16} /></span>
                  <p>בפתיחה הראשונה ממסך הבית, התחברי פעם אחת כדי להיכנס ללוח העבודה.</p>
                </div>
              ) : (
                <div className="stepup-guidance-card stepup-desktop-guidance" data-testid="desktop-install-guidance">
                  <div className="stepup-guidance-icon"><Smartphone size={19} /></div>
                  <div>
                    <h2>אפשר להמשיך גם עכשיו</h2>
                    <p>כדי להוסיף למסך הבית, פתחי את StepUp ב-Safari ב-iPhone או ב-Chrome ב-Android.</p>
                  </div>
                </div>
              )}

            </section>

            {showMiniPlayer && (
              <section className="stepup-mini-demo" aria-label="הדגמת התקנה קצרה">
                <div className="stepup-mini-player" data-testid="install-mini-player">
                  <svg
                    className="stepup-mini-svg"
                    viewBox="0 0 360 144"
                    role="img"
                    aria-label={platform === "ios" ? "אנימציה של הוספת StepUp ממסך Safari" : "אנימציה של הוספת StepUp מ-Chrome"}
                    preserveAspectRatio="xMidYMid meet"
                    data-testid="install-mini-svg"
                  >
                    <g className="stepup-mini-scene stepup-mini-scene-one" data-testid="mini-scene-1">
                      <rect x="10" y="9" width="340" height="126" rx="15" fill="#fff" stroke="#dce9e6" />
                      <text x="180" y="43" textAnchor="middle" direction="ltr" className="stepup-mini-domain">stepupapp.co</text>
                      <line x1="24" y1="88" x2="336" y2="88" stroke="#e7efed" />
                      {platform === "ios" ? (
                        <>
                          <circle className="stepup-mini-pulse" cx="78" cy="111" r="17" />
                          <path d="M78 119V102M71 109l7-7 7 7M68 116v6h20v-6" className="stepup-mini-share-icon" />
                          <text x="78" y="132" textAnchor="middle" className="stepup-mini-label">שיתוף</text>
                          <circle className="stepup-mini-pulse stepup-mini-pulse-delayed" cx="282" cy="111" r="17" />
                          <text x="282" y="116" textAnchor="middle" className="stepup-mini-menu-glyph">≡ / •••</text>
                          <text x="282" y="132" textAnchor="middle" className="stepup-mini-label">תפריט</text>
                        </>
                      ) : (
                        <>
                          <circle className="stepup-mini-pulse" cx="282" cy="52" r="17" />
                          <text x="282" y="58" textAnchor="middle" className="stepup-mini-menu-glyph">⋮</text>
                          <text x="282" y="82" textAnchor="middle" className="stepup-mini-label">תפריט Chrome</text>
                        </>
                      )}
                      <text x="180" y="73" textAnchor="middle" className="stepup-mini-browser-name">{platform === "ios" ? "Safari" : "Chrome"}</text>
                    </g>
                    <g className="stepup-mini-scene stepup-mini-scene-two" data-testid="mini-scene-2">
                      <rect x="28" y="12" width="304" height="120" rx="16" fill="#fff" stroke="#dce9e6" />
                      <rect x="43" y="23" width="274" height="98" rx="12" fill="#f8fbfa" />
                      <text x="180" y="45" textAnchor="middle" className="stepup-mini-browser-name">פעולות בדפדפן</text>
                      <line x1="58" y1="56" x2="302" y2="56" stroke="#e3ece9" />
                      <rect x="53" y="66" width="254" height="42" rx="10" fill="#e6f4f1" />
                      <circle className="stepup-mini-pulse" cx="77" cy="87" r="18" />
                      <path d="M77 79v16M69 87h16" stroke="#146c64" strokeWidth="2.5" strokeLinecap="round" />
                      <text x="190" y="92" textAnchor="middle" className="stepup-mini-action">הוספה למסך הבית</text>
                    </g>
                    <g className="stepup-mini-scene stepup-mini-scene-three" data-testid="mini-scene-3">
                      <rect x="10" y="9" width="340" height="126" rx="15" fill="#fff" stroke="#dce9e6" />
                      <text x="180" y="30" textAnchor="middle" className="stepup-mini-browser-name">אישור הוספה</text>
                      <image href={STEPUP_LOGO_SRC} x="151" y="39" width="58" height="58" preserveAspectRatio="xMidYMid meet" />
                      <text x="180" y="109" textAnchor="middle" className="stepup-mini-action">StepUp</text>
                      <rect x="268" y="16" width="65" height="28" rx="14" fill="#146c64" />
                      <text x="300" y="35" textAnchor="middle" className="stepup-mini-add">הוסף</text>
                      <circle className="stepup-mini-pulse" cx="300" cy="30" r="21" />
                    </g>
                  </svg>
                </div>
                <ol className="stepup-mini-steps" aria-label="שלבי ההתקנה">
                  {miniSteps.map((step, index) => (
                    <li
                      key={step.label}
                      className={activeStep === index ? "is-active" : ""}
                      aria-current={activeStep === index ? "step" : undefined}
                      data-testid={`install-mini-step-${index + 1}`}
                    >
                      <span>{index + 1}</span>{step.label}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {isInAppBrowser && (
              <section className="stepup-browser-switch" data-testid="full-browser-demo" aria-label="מעבר לדפדפן מלא">
                <div className="stepup-browser-switch-origin">
                  <span className="stepup-switch-browser-icon"><ExternalLink size={18} /></span>
                  <div><small>הקישור פתוח כרגע</small><strong>בדפדפן פנימי</strong></div>
                </div>
                <ArrowLeft className="stepup-switch-arrow" aria-hidden="true" />
                <div className="stepup-browser-switch-destination">
                  <span className="stepup-switch-browser-icon"><Smartphone size={18} /></span>
                  <div><small>ממשיכים אל</small><strong>{platform === "ios" ? "Safari" : "Chrome"}</strong></div>
                </div>
              </section>
            )}
            </div>
          </div>
          <footer className="stepup-install-footer" data-testid="install-guide-footer">
            <Button className="stepup-continue-button" onClick={onContinue} data-testid="continue-to-workboard">
              {isExistingUser ? "סגירה" : "המשך ללוח העבודה"}
              {!isExistingUser && <ArrowLeft size={18} />}
            </Button>
            <span className="stepup-footer-caption">ההתקנה אופציונלית · אפשר להוסיף בכל שלב</span>
          </footer>
        </div>
      </div>
    </div>,
    document.body,
  );
}
