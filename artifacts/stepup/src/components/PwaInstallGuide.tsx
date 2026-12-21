import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ArrowDownToLine, ArrowLeft, Check, ChevronLeft, ChevronRight, Copy, ExternalLink, MousePointer2, Smartphone } from "lucide-react";
import { BrandMark, StepUpWordmark } from "./BrandMark";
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
  presentation?: "dialog" | "public-page";
  isAuthenticated?: boolean;
};

export const IOS_INSTALL_STEPS = [
  {
    image: "ios-step-1.webp",
    title: "פותחים את תפריט Safari",
    instruction: "בדף StepUp הקישי על תפריט Safari בסרגל התחתון (≡).",
    alt: "דף StepUp ב-Safari, עם תפריט הדפדפן בסרגל התחתון",
  },
  {
    image: "ios-step-2.webp",
    title: "בוחרים שיתוף",
    instruction: "בתפריט Safari הקישי על Share כדי לפתוח את אפשרויות השיתוף.",
    alt: "תפריט Safari פתוח ובו האפשרות Share",
  },
  {
    image: "ios-step-3.webp",
    title: "פותחים את כל הפעולות",
    instruction: "בגיליון השיתוף הקישי על View More כדי להציג פעולות נוספות.",
    alt: "גיליון השיתוף של Safari לפני הרחבת רשימת הפעולות",
  },
  {
    image: "ios-step-4.webp",
    title: "מוסיפים למסך הבית",
    instruction: "ברשימת הפעולות הקישי על Add to Home Screen.",
    alt: "רשימת פעולות Safari עם Add to Home Screen",
  },
  {
    image: "ios-step-5.webp",
    title: "מאשרים את ההוספה",
    instruction: "השאירי את השם StepUp והקישי על Add.",
    alt: "חלונית Add to Home Screen עם השם StepUp",
  },
  {
    image: "ios-step-6.webp",
    title: "פותחים את StepUp",
    instruction: "סמל StepUp נוסף למסך הבית. הקישי עליו כדי לפתוח.",
    alt: "סמל StepUp לבדו על רקע נקי, לאחר הוספה למסך הבית",
  },
] as const;
export const ANDROID_INSTALL_STEPS = [
  {
    image: "android-step-1.svg",
    title: "פותחים את תפריט Chrome",
    instruction: "הקישי על שלוש הנקודות שבפינה העליונה של Chrome.",
    alt: "Chrome פתוח באתר StepUp, עם סימון על תפריט שלוש הנקודות",
  },
  {
    image: "android-step-2.svg",
    title: "בוחרים התקנת אפליקציה",
    instruction: "בתפריט Chrome הקישי על התקנת אפליקציה או הוספה למסך הבית.",
    alt: "תפריט Chrome פתוח, עם סימון על התקנת אפליקציה",
  },
  {
    image: "android-step-3.svg",
    title: "מאשרים התקנה",
    instruction: "בחלונית האישור הקישי על התקנה. סמל StepUp יופיע במסך הבית.",
    alt: "חלונית אישור התקנת StepUp עם סימון על כפתור ההתקנה",
  },
] as const;
const IOS_TAP_MARKERS = [
  { left: "20%", top: "91.2%", width: "16.5%", height: "5.4%", badgeLeft: "45%", badgeTop: "84.5%", shape: "pill" },
  { left: "18%", top: "47.4%", width: "64%", height: "6.2%", badgeLeft: "83%", badgeTop: "47.5%", shape: "row" },
  { left: "75.5%", top: "86.7%", width: "15%", height: "7.5%", badgeLeft: "55%", badgeTop: "82.2%", shape: "pill" },
  { left: "4.5%", top: "85.3%", width: "91%", height: "5.5%", badgeLeft: "54%", badgeTop: "79.8%", shape: "row" },
  { left: "80.5%", top: "8.3%", width: "15.5%", height: "5.2%", badgeLeft: "51%", badgeTop: "16.5%", shape: "pill" },
  { left: "31.5%", top: "37.2%", width: "37%", height: "17%", badgeLeft: "69%", badgeTop: "35.5%", shape: "pill" },
] as const;
const androidSteps = [
  "פתחי את תפריט Chrome בלחיצה על ⋮ בפינה העליונה.",
  "בחרי ״התקנת אפליקציה״ או ״הוספה למסך הבית״.",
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
  presentation = "dialog",
  isAuthenticated = false,
}: PwaInstallGuideProps) {
  const [activeStep, setActiveStep] = useState(0);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [selectedPlatform, setSelectedPlatform] = useState<"ios" | "android">(() => {
    if (typeof window !== "undefined") {
      const requestedPlatform = new URLSearchParams(window.location.search).get("platform");
      if (requestedPlatform === "ios" || requestedPlatform === "android") return requestedPlatform;
    }
    return platform === "android" ? "android" : "ios";
  });
  const [installing, setInstalling] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onContinueRef = useRef(onContinue);
  onContinueRef.current = onContinue;
  const isPublicPage = presentation === "public-page";
  const isExistingUser = entry === "existing-user";
  const guidePlatform = isPublicPage ? selectedPlatform : platform;
  const showIosCarousel = guidePlatform === "ios" && (isPublicPage || !isInAppBrowser);
  const showAndroidCarousel = isPublicPage && guidePlatform === "android";
  const showAndroidFallback = guidePlatform === "android" && !canPromptInstall && !isPublicPage && !isInAppBrowser;
  const showAndroidPrompt = guidePlatform === "android" && canPromptInstall && (isPublicPage || !isInAppBrowser);
  const showStepCarousel = showIosCarousel || showAndroidCarousel;
  const carouselSteps = guidePlatform === "android" ? ANDROID_INSTALL_STEPS : IOS_INSTALL_STEPS;
  const carouselStepCount = carouselSteps.length;

  useEffect(() => {
    if (!showStepCarousel || !autoAdvance || typeof window === "undefined") return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (reduceMotion?.matches) return;
    const timer = window.setInterval(() => setActiveStep((step) => (step + 1) % carouselStepCount), 3200);
    return () => window.clearInterval(timer);
  }, [autoAdvance, carouselStepCount, showStepCarousel]);

  useEffect(() => {
    if (isPublicPage || typeof document === "undefined") return;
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
      if (!dialogRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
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
  }, [isPublicPage]);

  const selectPlatform = (nextPlatform: "ios" | "android") => {
    setSelectedPlatform(nextPlatform);
    setActiveStep(0);
    setAutoAdvance(true);
  };

  const selectStep = (step: number) => {
    setActiveStep(step);
    setAutoAdvance(false);
  };

  const install = async () => {
    setInstalling(true);
    try {
      await onInstall();
    } finally {
      setInstalling(false);
    }
  };

  if (typeof document === "undefined") return null;

  const guideCard = (
    <div
      ref={dialogRef}
      dir="rtl"
      className={`stepup-install-dialog${isPublicPage ? " stepup-public-install-card" : ""}`}
      role={isPublicPage ? undefined : "dialog"}
      aria-modal={isPublicPage ? undefined : "true"}
      aria-labelledby="stepup-install-title"
      aria-describedby="stepup-install-description"
      tabIndex={isPublicPage ? undefined : -1}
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
            {!isPublicPage && (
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
            )}
          </header>

          {isPublicPage && (
            <nav className="stepup-platform-tabs" role="tablist" aria-label="בחירת מדריך התקנה">
              <button
                type="button"
                role="tab"
                aria-selected={selectedPlatform === "ios"}
                className={selectedPlatform === "ios" ? "is-active" : ""}
                onClick={() => selectPlatform("ios")}
                data-testid="install-platform-ios"
              >
                iPhone
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={selectedPlatform === "android"}
                className={selectedPlatform === "android" ? "is-active" : ""}
                onClick={() => selectPlatform("android")}
                data-testid="install-platform-android"
              >
                Android
              </button>
            </nav>
          )}

          <div className="stepup-guide-scroll" data-testid="install-guide-scroll">
            <div className="stepup-guide-layout">
            <section className="stepup-guide-copy">
              <div className="stepup-kicker">
                <span className="stepup-kicker-dot" /> {isExistingUser ? "גישה מהירה לעבודה" : "עוד רגע מתחילות"}
              </div>
              <div className="stepup-guide-heading">
                <h1 id="stepup-install-title">
                  {isPublicPage
                    ? "כך מוסיפים את StepUp למסך הבית"
                    : isExistingUser
                    ? "שמרי את StepUp במסך הבית"
                    : "החשבון אומת בהצלחה — הוסיפי את StepUp למסך הבית"}
                </h1>
                <p id="stepup-install-description">
                  גישה מהירה ללוח העבודה, בדיוק בין טיפול לטיפול.
                </p>
              </div>

              {isInAppBrowser && !isPublicPage ? (
                <div className="stepup-guidance-card" data-testid="in-app-browser-guidance">
                  <div className="stepup-guidance-icon"><ExternalLink size={19} /></div>
                  <div>
                    <h2>כדי להוסיף את StepUp, פתחי את הקישור בדפדפן</h2>
                    <p>{guidePlatform === "ios" ? "פתחי את הקישור ב-Safari, ואז הוסיפי את StepUp למסך הבית." : "פתחי את הקישור ב-Chrome, ואז בחרי באפשרות ההתקנה."}</p>
                  </div>
                  {guidePlatform === "ios" && (
                    <Button className="stepup-copy-button" variant="outline" onClick={() => void onCopyLink()} data-testid="copy-install-link">
                      {copied ? <Check /> : <Copy />}
                      {copied ? "הקישור הועתק" : "העתקת קישור לפתיחה ב-Safari"}
                    </Button>
                  )}
                  {guidePlatform === "android" && (
                    <Button className="stepup-install-button" onClick={onOpenChrome} data-testid="open-in-chrome">
                      <ExternalLink size={18} /> פתיחה ב-Chrome
                    </Button>
                  )}
                  {copied && guidePlatform === "ios" && (
                    <span role="status" className="stepup-copy-status" data-testid="install-link-copied">
                      הקישור הועתק
                    </span>
                  )}
                </div>
              ) : guidePlatform === "android" ? (
                showAndroidPrompt ? (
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
              ) : guidePlatform === "ios" ? (
                !isPublicPage && (
                  <div className="stepup-ios-note" data-testid="ios-first-launch-note">
                    <span className="stepup-note-check"><Check size={16} /></span>
                    <p>בפתיחה הראשונה ממסך הבית, התחברי פעם אחת כדי להיכנס ללוח העבודה.</p>
                  </div>
                )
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

            {showStepCarousel && (
              <section
                className="stepup-ios-carousel"
                aria-label={guidePlatform === "android" ? "מדריך התקנה ב-Android" : "מדריך התקנה באייפון"}
                data-testid={guidePlatform === "android" ? "android-install-carousel" : "ios-install-carousel"}
              >
                <div className="stepup-carousel-heading">
                  <span>{guidePlatform === "android" ? "Chrome · Android" : "Safari · iPhone"}</span>
                  <span data-testid={`${guidePlatform}-step-status`}>שלב {activeStep + 1} מתוך {carouselStepCount}</span>
                </div>
                <div className="stepup-ios-screenshot-frame">
                  <div className="stepup-screenshot-stage">
                    <img
                      src={`${import.meta.env.BASE_URL}pwa-guide/${carouselSteps[activeStep].image}`}
                      alt={carouselSteps[activeStep].alt}
                      className="stepup-ios-screenshot"
                      loading={activeStep === 0 ? "eager" : "lazy"}
                      decoding="async"
                      data-testid={guidePlatform === "android" ? "android-step-image" : "ios-step-image"}
                    />
                    {guidePlatform === "ios" && (
                      <div className="stepup-ios-tap-callouts" aria-hidden="true">
                        <span
                          className="stepup-ios-tap-marker"
                          data-testid="ios-tap-marker"
                          data-step={activeStep + 1}
                          data-shape={IOS_TAP_MARKERS[activeStep].shape}
                          style={{
                            left: IOS_TAP_MARKERS[activeStep].left,
                            top: IOS_TAP_MARKERS[activeStep].top,
                            width: IOS_TAP_MARKERS[activeStep].width,
                            height: IOS_TAP_MARKERS[activeStep].height,
                          }}
                        >
                          <span className="stepup-ios-tap-ring" />
                        </span>
                        <span
                          className="stepup-ios-tap-label"
                          style={{
                            left: IOS_TAP_MARKERS[activeStep].badgeLeft,
                            top: IOS_TAP_MARKERS[activeStep].badgeTop,
                          }}
                        >
                          <MousePointer2 size={11} strokeWidth={2.6} />
                          לחצי כאן
                        </span>
                      </div>
                    )}
                  </div>
                </div>
                <div className="stepup-ios-step-copy" aria-live="polite">
                  <h2>{carouselSteps[activeStep].title}</h2>
                  <p>{carouselSteps[activeStep].instruction}</p>
                </div>
                <div className="stepup-ios-carousel-controls">
                  <Button
                    type="button"
                    variant="outline"
                    className="stepup-carousel-arrow"
                    onClick={() => selectStep(Math.max(0, activeStep - 1))}
                    disabled={activeStep === 0}
                    aria-label="השלב הקודם"
                    data-testid="ios-step-previous"
                  >
                    <ChevronRight size={18} /> הקודם
                  </Button>
                  <div className="stepup-ios-step-buttons" role="group" aria-label="בחירת שלב">
                    {carouselSteps.map((step, index) => (
                      <button
                        key={step.image}
                        type="button"
                        className={activeStep === index ? "is-active" : ""}
                        aria-label={`שלב ${index + 1}: ${step.title}`}
                        aria-current={activeStep === index ? "step" : undefined}
                        onClick={() => selectStep(index)}
                        data-testid={`${guidePlatform}-step-${index + 1}`}
                      >
                        {index + 1}
                      </button>
                    ))}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    className="stepup-carousel-arrow"
                    onClick={() => selectStep(Math.min(carouselStepCount - 1, activeStep + 1))}
                    disabled={activeStep === carouselStepCount - 1}
                    aria-label="השלב הבא"
                    data-testid="ios-step-next"
                  >
                    הבא <ChevronLeft size={18} />
                  </Button>
                </div>
                {!autoAdvance && (
                  <span className="stepup-carousel-paused" data-testid={`${guidePlatform}-carousel-paused`}>
                    ההצגה האוטומטית נעצרה
                  </span>
                )}
              </section>
            )}

            {showAndroidFallback && (
              <section className="stepup-android-fallback" aria-label="התקנה דרך תפריט Chrome" data-testid="android-install-fallback">
                <BrandMark className="stepup-android-app-icon" />
                <div>
                  <h2>התקנה דרך Chrome</h2>
                  <ol>
                    {androidSteps.map((instruction, index) => (
                      <li key={instruction}><span>{index + 1}</span>{instruction}</li>
                    ))}
                  </ol>
                </div>
              </section>
            )}

            {isInAppBrowser && !isPublicPage && (
              <section className="stepup-browser-switch" data-testid="full-browser-demo" aria-label="מעבר לדפדפן מלא">
                <div className="stepup-browser-switch-origin">
                  <span className="stepup-switch-browser-icon"><ExternalLink size={18} /></span>
                  <div><small>הקישור פתוח כרגע</small><strong>בדפדפן פנימי</strong></div>
                </div>
                <ArrowLeft className="stepup-switch-arrow" aria-hidden="true" />
                <div className="stepup-browser-switch-destination">
                  <span className="stepup-switch-browser-icon"><Smartphone size={18} /></span>
                  <div><small>ממשיכים אל</small><strong>{guidePlatform === "ios" ? "Safari" : "Chrome"}</strong></div>
                </div>
              </section>
            )}
            </div>
          </div>
          <footer className="stepup-install-footer" data-testid="install-guide-footer">
            {isPublicPage ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="stepup-copy-button"
                  onClick={() => void onCopyLink()}
                  data-testid="copy-public-install-link"
                >
                  {copied ? <Check size={18} /> : <Copy size={18} />}
                  {copied ? "הקישור הועתק" : "העתקת קישור התקנה"}
                </Button>
                {isAuthenticated ? (
                  <Button className="stepup-continue-button" onClick={onContinue} data-testid="continue-to-workboard">
                    המשך ללוח העבודה <ArrowLeft size={18} />
                  </Button>
                ) : (
                  <div className="stepup-public-auth-actions">
                    <Link to="/auth" className="stepup-public-auth-link" data-testid="install-login-link">כניסה למערכת</Link>
                    <Link to="/join" className="stepup-public-signup-link" data-testid="install-signup-link">פתיחת חשבון חינם</Link>
                  </div>
                )}
                {copied && <span role="status" className="stepup-copy-status">הקישור הועתק</span>}
              </>
            ) : (
              <>
                <Button className="stepup-continue-button" onClick={onContinue} data-testid="continue-to-workboard">
                  {isExistingUser ? "סגירה" : "המשך ללוח העבודה"}
                  {!isExistingUser && <ArrowLeft size={18} />}
                </Button>
                <span className="stepup-footer-caption">ההתקנה אופציונלית · אפשר להוסיף בכל שלב</span>
              </>
            )}
          </footer>
        </div>
    </div>
  );

  if (isPublicPage) {
    return <main className="stepup-public-install-page">{guideCard}</main>;
  }

  return createPortal(
    <div
      className="stepup-install-overlay"
      data-testid="pwa-install-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) onContinue();
      }}
    >
      {guideCard}
    </div>,
    document.body,
  );
}
