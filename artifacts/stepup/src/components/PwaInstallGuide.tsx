import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDownToLine, ArrowLeft, Check, ChevronLeft, Copy, ExternalLink, Plus, Share, Smartphone, MoreVertical, Menu } from "lucide-react";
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
};

const safariSteps = [
  { label: "פתיחת השיתוף", title: "פותחים את תפריט השיתוף", description: "הקישי על שיתוף, או פתחי את תפריט Safari (≡ / •••) ליד stepupapp.co ובחרי ״שיתוף״.", kind: "share" },
  { label: "הוספה למסך הבית", title: "בוחרים הוספה למסך הבית", description: "מצאי את האפשרות ברשימת הפעולות.", kind: "sheet" },
  { label: "אישור והוספה", title: "מוסיפים את StepUp", description: "הקישי על הוספה בפינה העליונה.", kind: "confirm" },
] as const;
const androidSteps = [
  { label: "פתיחת התפריט", title: "פותחים את תפריט הדפדפן", description: "הקישי על ⋮ בפינה העליונה.", kind: "menu" },
  { label: "בחירת התקנה", title: "בוחרים התקנת אפליקציה", description: "אפשר לבחור גם ״הוספה למסך הבית״.", kind: "install" },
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
  const showSafariGuide = platform === "ios" && !isInAppBrowser;
  const showAndroidGuide = platform === "android" && !isInAppBrowser && !canPromptInstall;

  useEffect(() => {
    if ((!showSafariGuide && !showAndroidGuide) || typeof window === "undefined") return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (reduceMotion?.matches) return;
    const stepCount = showSafariGuide ? safariSteps.length : androidSteps.length;
    const timer = window.setInterval(() => setActiveStep((step) => (step + 1) % stepCount), 2800);
    return () => window.clearInterval(timer);
  }, [showSafariGuide, showAndroidGuide]);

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
                <div className="stepup-guidance-card" data-testid="android-install-guidance">
                  <div className="stepup-guidance-icon"><Smartphone size={19} /></div>
                  <div>
                    <h2>{canPromptInstall ? "StepUp מוכנה להוספה" : "פותחים את תפריט Chrome"}</h2>
                    <p>{canPromptInstall ? "התקיני את StepUp כדי לפתוח את לוח העבודה ממסך הבית." : "בתפריט הדפדפן בחרי ״התקנת האפליקציה״ או ״הוספה למסך הבית״."}</p>
                  </div>
                  {canPromptInstall && (
                    <Button className="stepup-install-button" onClick={() => void install()} disabled={installing} data-testid="android-install">
                      <ArrowDownToLine size={18} />
                      {installing ? "מתקינה…" : "התקנת StepUp למסך הבית"}
                    </Button>
                  )}
                </div>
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

            {showSafariGuide && (
              <section className="stepup-safari-section" aria-label="הדגמת הוספה למסך הבית">
                <div className="stepup-safari-topline">
                  <div>
                    <span className="stepup-safari-eyebrow">Safari · iPhone</span>
                    <h2>כך זה נראה</h2>
                  </div>
                  <span className="stepup-step-count" data-testid="safari-step-status">{String(activeStep + 1).padStart(2, "0")} <i>/ 03</i></span>
                </div>
                <div className="stepup-safari-device">
                  <div className="stepup-safari-screen" data-testid="safari-simulator">
                    {activeStep === 0 && (
                      <>
                        <div className="stepup-page-placeholder">
                          <div className="stepup-sim-brand"><BrandMark className="stepup-sim-mark" /><span>StepUp</span></div>
                          <div className="stepup-sim-line wide" /><div className="stepup-sim-line short" />
                          <div className="stepup-sim-content"><span /><span /><span /></div>
                        </div>
                        <div className="stepup-browser-toolbar">
                          <div className="stepup-safari-domain-bar" dir="ltr">
                            <span>stepupapp.co</span>
                            <span className="stepup-safari-menu-control" aria-label="תפריט Safari, סימן ≡ או שלוש נקודות" data-testid="safari-menu-control">
                              <Menu size={13} aria-hidden="true" /><span>•••</span>
                            </span>
                          </div>
                          <Share className="toolbar-share" aria-hidden="true" />
                        </div>
                        <span className="stepup-tap-halo" aria-hidden="true" />
                        <span className="stepup-tap-cue" aria-hidden="true">שיתוף / תפריט</span>
                      </>
                    )}
                    {activeStep === 1 && (
                      <>
                        <div className="stepup-share-backdrop">
                          <div className="stepup-browser-url faded" dir="ltr"><span>stepupapp.co</span></div>
                          <div className="stepup-faded-content"><span /><span /><span /></div>
                        </div>
                        <div className="stepup-share-sheet">
                          <div className="stepup-sheet-handle" />
                          <div className="stepup-sheet-label">שיתוף</div>
                          <div className="stepup-neutral-browser-row"><span className="stepup-neutral-icon" /><span className="stepup-neutral-url" dir="ltr">stepupapp.co</span></div>
                          <div className="stepup-action-filter"><span>פעולות בדפדפן</span><Menu size={13} aria-hidden="true" /></div>
                          <div className="stepup-add-action"><span className="stepup-action-icon"><Plus size={18} /></span><strong>הוספה למסך הבית</strong><ChevronLeft size={17} /></div>
                        </div>
                      </>
                    )}
                    {activeStep === 2 && (
                      <div className="stepup-confirm-view">
                        <div className="stepup-confirm-top"><strong>הוספה</strong><span>ביטול</span></div>
                        <div className="stepup-home-preview">
                          <div className="stepup-home-icon"><BrandMark className="stepup-home-heart" /></div>
                          <span className="stepup-home-label">StepUp</span>
                          <span className="stepup-confirm-domain" dir="ltr">stepupapp.co</span>
                          <div className="stepup-home-tiles" aria-hidden="true"><span /><span /><span /></div>
                        </div>
                        <div className="stepup-confirm-rule" />
                      </div>
                    )}
                  </div>
                </div>
                <div className="stepup-step-caption" aria-live="polite">
                  <div><span>שלב {activeStep + 1}</span><h3>{safariSteps[activeStep].title}</h3><p>{safariSteps[activeStep].description}</p></div>
                  <div className="stepup-step-selectors" role="group" aria-label="בחירת שלב בהדגמה">
                    {safariSteps.map((step, index) => (
                      <button
                        type="button"
                        key={step.kind}
                        className={`stepup-step-dot ${activeStep === index ? "is-active" : ""}`}
                        aria-label={`שלב ${index + 1}: ${step.label}`}
                        aria-pressed={activeStep === index}
                        onClick={() => setActiveStep(index)}
                        data-testid={`safari-step-${index + 1}`}
                      />
                    ))}
                  </div>
                </div>
                <p className="stepup-ios-footnote">
                  {isExistingUser
                    ? "ההתקנה אופציונלית; אפשר להמשיך לעבוד גם בלי להוסיף למסך הבית."
                    : "בפתיחה הראשונה, התחברי פעם אחת כדי להתחיל."}
                </p>
              </section>
            )}

            {showAndroidGuide && (
              <section className="stepup-android-section" aria-label="הדגמת התקנה בדפדפן Android">
                <div className="stepup-safari-topline">
                  <div>
                    <span className="stepup-safari-eyebrow">Android · Chrome</span>
                    <h2>כך מוסיפים את StepUp</h2>
                  </div>
                  <span className="stepup-step-count" data-testid="android-step-status">
                    {activeStep + 1} <i>/ 02</i>
                  </span>
                </div>
                <div className="stepup-android-device" data-testid="android-install-simulator">
                  <div className="stepup-android-url" dir="ltr">
                    <span>stepupapp.co</span><MoreVertical size={17} aria-hidden="true" />
                  </div>
                  {activeStep === 0 ? (
                    <div className="stepup-android-menu">
                      <div className="stepup-menu-title">תפריט דפדפן</div>
                      <span className="stepup-menu-neutral" />
                      <span className="stepup-menu-neutral short" />
                      <div className="stepup-menu-target"><MoreVertical size={17} /><strong>התקנת אפליקציה</strong></div>
                    </div>
                  ) : (
                    <div className="stepup-android-confirm">
                      <span className="stepup-android-brand"><BrandMark className="stepup-sim-mark" /><b>StepUp</b></span>
                      <p>התקנת האפליקציה</p>
                      <div className="stepup-install-choice"><Plus size={17} /><strong>הוספה למסך הבית</strong></div>
                    </div>
                  )}
                </div>
                <div className="stepup-step-caption">
                  <div>
                    <span>שלב {activeStep + 1}</span>
                    <h3>{androidSteps[activeStep].title}</h3>
                    <p>{androidSteps[activeStep].description}</p>
                  </div>
                  <div className="stepup-step-selectors" role="group" aria-label="בחירת שלב בהדגמה">
                    {androidSteps.map((step, index) => (
                      <button
                        type="button"
                        key={step.kind}
                        className={`stepup-step-dot ${activeStep === index ? "is-active" : ""}`}
                        aria-label={`שלב ${index + 1}: ${step.label}`}
                        aria-pressed={activeStep === index}
                        onClick={() => setActiveStep(index)}
                        data-testid={`android-step-${index + 1}`}
                      />
                    ))}
                  </div>
                </div>
              </section>
            )}

            {platform === "android" && canPromptInstall && !isInAppBrowser && (
              <section className="stepup-android-ready" data-testid="android-home-preview" aria-label="תצוגת StepUp במסך הבית">
                <div className="stepup-ready-screen">
                  <div className="stepup-ready-brand">
                    <BrandMark className="stepup-ready-icon" />
                    <span>StepUp</span>
                  </div>
                  <div className="stepup-ready-tiles" aria-hidden="true"><span /><span /><span /></div>
                </div>
                <p>סמל StepUp יופיע לצד האריחים במסך הבית.</p>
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
              המשך ללוח העבודה <ArrowLeft size={18} />
            </Button>
            <span className="stepup-footer-caption">ההתקנה אופציונלית · אפשר להוסיף בכל שלב</span>
          </footer>
        </div>
      </div>
    </div>,
    document.body,
  );
}
