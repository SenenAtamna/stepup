"use client";

import React, { useEffect, useRef, useState } from "react";
import { SignupPlanCopy } from "@/components/public/SignupPlanCopy";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";
import { BrandMark, StepUpWordmark } from "@/components/BrandMark";
import { AdminWhatsAppHelp } from "@/components/AdminWhatsAppHelp";
import { MarketingTrackingConsentBanner } from "@/components/MetaTrackingConsent";
import { SELF_SIGNUP_PROFESSION_LABELS } from "@/utils/profession-form-config";
import { DEFAULT_FREE_CHILD_LIMIT } from "@/lib/admin-catalog";
import {
  captureCampaignAttribution,
  getBoundedElapsedSeconds,
  trackCampaignEvent,
} from "@/lib/analytics";
import { trackGoogleAdsLeadConversion } from "@/lib/google-ads";
import { trackMetaRegistration } from "@/lib/meta-pixel";
import {
  captureFirstTouchAttribution,
  clearFirstTouchAttribution,
  getFirstTouchAttribution,
} from "@/lib/utm-attribution";

type SignupField = "fullName" | "email" | "profession" | "password" | "phone";
type SignupFieldErrors = Partial<Record<SignupField, string>>;

const signupFieldOrder: SignupField[] = ["fullName", "email", "profession", "password", "phone"];
const signupFieldAnalyticsNames: Record<SignupField, string> = {
  fullName: "full_name",
  email: "email",
  profession: "profession",
  password: "password",
  phone: "phone",
};
const signupEmailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normalizePhone = (value: string) => value.trim().replace(/[\s\-().]/g, "");
const isValidPhone = (value: string) => {
  const normalized = normalizePhone(value);
  return /^\+972[1-9]\d{7,8}$/.test(normalized) || /^0[1-9]\d{7,8}$/.test(normalized);
};
const RESEND_COOLDOWN_SECONDS = 60;

const Join = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [loading, setLoading] = useState(false);
  const [marketingConsentBannerVisible, setMarketingConsentBannerVisible] = useState(false);
  const [signupTakingLonger, setSignupTakingLonger] = useState(false);
  const [sent, setSent] = useState(false);
  const [confirmationEmailPending, setConfirmationEmailPending] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendMessage, setResendMessage] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [profession, setProfession] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [serviceUpdatesConsent, setServiceUpdatesConsent] = useState(false);
  const [emailMarketingConsent, setEmailMarketingConsent] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<SignupFieldErrors>({});
  const [existingAccountNotice, setExistingAccountNotice] = useState(false);
  const signupFormViewedAt = useRef<number | null>(null);
  const signupSubmissionInFlight = useRef(false);

  const clearFieldError = (field: SignupField) => {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  useEffect(() => {
    captureFirstTouchAttribution(location.search, location.pathname);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (signupFormViewedAt.current === null) {
      signupFormViewedAt.current = Date.now();
    }
    captureCampaignAttribution();
    trackCampaignEvent("signup_form_view", { location: "join_form" });
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((remaining) => Math.max(0, remaining - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown > 0]);

  useEffect(() => {
    if (!loading) {
      setSignupTakingLonger(false);
      return;
    }
    const timer = window.setTimeout(() => setSignupTakingLonger(true), 7000);
    return () => window.clearTimeout(timer);
  }, [loading]);

  const handleResendConfirmation = async () => {
    if (resendLoading || resendCooldown > 0) return;
    setResendLoading(true);
    setResendCooldown(RESEND_COOLDOWN_SECONDS);
    setResendMessage(null);
    try {
      const { data, error } = await invokeApi(
        "resend-confirmation",
        { email: email.trim() },
        { allowAnon: true },
      );
      if (error || data?.success !== true) {
        if (error?.status === 429) {
          setResendCooldown(
            Math.max(1, error.retryAfterSeconds ?? RESEND_COOLDOWN_SECONDS),
          );
          setResendMessage({
            kind: "error",
            text: "כבר התקבלה בקשת אימות לאחרונה. נסו שוב כשההמתנה תסתיים.",
          });
        } else {
          setResendMessage({
            kind: "error",
            text:
              error?.message ||
              "לא ניתן להשלים את הבקשה כרגע. נסו שוב לאחר שההמתנה תסתיים.",
          });
        }
        return;
      }
      setResendCooldown(
        Math.max(1, data.cooldownSeconds ?? RESEND_COOLDOWN_SECONDS),
      );
      setResendMessage({
        kind: "success",
        text:
          "אם ניתן לשלוח אימות לכתובת הזו, ההודעה תגיע בקרוב. בדקו גם בתיקיית הספאם.",
      });
    } catch {
      setResendMessage({
        kind: "error",
        text: "לא ניתן להשלים את הבקשה כרגע. נסו שוב לאחר שההמתנה תסתיים.",
      });
    } finally {
      setResendLoading(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (signupSubmissionInFlight.current) return;
    const nextErrors: SignupFieldErrors = {};
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) nextErrors.fullName = "יש להזין שם מלא";
    if (!trimmedEmail) {
      nextErrors.email = "יש להזין כתובת אימייל";
    } else if (!signupEmailPattern.test(trimmedEmail.toLowerCase())) {
      nextErrors.email = "יש להזין כתובת אימייל תקינה";
    }
    if (!profession) nextErrors.profession = "יש לבחור מקצוע";
    if (!password) {
      nextErrors.password = "יש להזין סיסמה";
    } else if (password.length < 8) {
      nextErrors.password = "הסיסמה חייבת להכיל לפחות 8 תווים";
    }
    if (phone.trim() && !isValidPhone(phone)) {
      nextErrors.phone = "מספר הטלפון אינו תקין. הזינו מספר ישראלי, למשל 050-1234567";
    }

    const invalidFields = signupFieldOrder.filter((field) => nextErrors[field]);
    if (invalidFields.length > 0) {
      setFieldErrors(nextErrors);
      const firstInvalidField = invalidFields[0];
      const reason = invalidFields.length > 1
        ? "multiple_invalid_fields"
        : firstInvalidField === "email" && trimmedEmail
          ? "invalid_email"
          : firstInvalidField === "password" && password
            ? "short_password"
            : firstInvalidField === "phone" && phone.trim()
              ? "invalid_phone"
            : `missing_${signupFieldAnalyticsNames[firstInvalidField]}`;
      trackCampaignEvent("signup_failed", {
        stage: "validation",
        reason,
        invalid_fields: invalidFields.map((field) => signupFieldAnalyticsNames[field]).join(","),
      });
      document.getElementById(`join-${firstInvalidField === "fullName" ? "full-name" : firstInvalidField}`)?.focus();
      return;
    }
    setFieldErrors({});
    setExistingAccountNotice(false);

    signupSubmissionInFlight.current = true;
    setLoading(true);
    trackCampaignEvent("signup_valid_submission", { location: "join_form" });
    const signupAttribution = getFirstTouchAttribution();
    try {
      const { data, error } = await invokeApi(
        "join-request",
        {
          full_name: trimmedName,
          email: trimmedEmail,
          phone: phone.trim(),
          service_updates_consent: serviceUpdatesConsent,
          email_marketing_consent: emailMarketingConsent,
          profession,
          password,
          ...(signupAttribution ? { signup_attribution: signupAttribution } : {}),
        },
        { allowAnon: true },
      );
      if (error || data?.error || data?.emailConfirmationRequired !== true) {
        trackCampaignEvent("signup_failed", { stage: "request", reason: "api_error" });
        const message = data?.error || error?.message;
        const isHebrewMessage = typeof message === "string" && /[\u0590-\u05ff]/u.test(message);
        if (error?.status === 409) setExistingAccountNotice(true);
        showError(
          isHebrewMessage
            ? message
            : error?.status === 409
              ? "ייתכן שכבר נוצר חשבון לכתובת הזו. נסו להתחבר או לבקש קישור אימות מחדש."
              : error?.status === 429
                ? "נשלחו יותר מדי בקשות בזמן קצר. המתינו מעט ונסו שוב."
                : "לא הצלחנו להשלים את ההרשמה. בדקו את החיבור ונסו שוב; אם החשבון כבר נוצר, עברו לכניסה ובקשו קישור אימות.",
        );
        return;
      }
      clearFirstTouchAttribution();
      setSent(true);
      setConfirmationEmailPending(data?.emailConfirmationPending === true);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      trackGoogleAdsLeadConversion("/join");
      trackMetaRegistration("/join");
      trackCampaignEvent("signup_completed", {
        location: "join_form",
        duration_seconds: getBoundedElapsedSeconds(
          signupFormViewedAt.current ?? Date.now(),
        ),
      });
      if (data?.emailConfirmationSent !== false) {
        showSuccess("שלחנו קישור אימות לכתובת האימייל. יש לאמת אותה לפני הכניסה לחשבון.");
      } else {
        showError("החשבון נוצר, אך לא הצלחנו לאשר את שליחת קישור האימות. אפשר לבקש שליחה מחדש.");
      }
    } catch {
      trackCampaignEvent("signup_failed", { stage: "request", reason: "unexpected_error" });
      showError(
        "לא הצלחנו להשלים את ההרשמה. בדקו את החיבור ונסו שוב; אם החשבון כבר נוצר, עברו לכניסה ובקשו קישור אימות.",
      );
    } finally {
      signupSubmissionInFlight.current = false;
      setLoading(false);
    }
  };

  return (
    <main
      data-testid="join-page-root"
      className={`join-page min-h-[100dvh] px-4 ${
        marketingConsentBannerVisible ? "pb-36 sm:pb-8" : "pb-8"
      } pt-4 sm:px-6 sm:pt-6`}
      dir="rtl"
    >
      <MarketingTrackingConsentBanner
        placement="join"
        onVisibilityChange={setMarketingConsentBannerVisible}
      />
      <div className="join-shell mx-auto max-w-[1080px]">
        <header className="join-header flex items-center justify-between">
          <button
            type="button"
            data-testid="button-home"
            className="join-brand flex items-center gap-2.5"
            onClick={() => navigate("/")}
            aria-label="StepUp — לעמוד הבית"
          >
            <BrandMark className="join-brand-mark h-9 w-9" />
            <StepUpWordmark className="text-base" />
          </button>
          <button
            type="button"
            data-testid="button-login"
            className="join-login-link"
            onClick={() => navigate("/auth")}
          >
            כבר יש לך חשבון?
            <span>כניסה</span>
            <ArrowLeft size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="join-layout mt-7 sm:mt-10">
          <section className="join-intro" aria-labelledby="join-title">
            <div className="join-eyebrow">
              <span className="join-eyebrow-dot" />
              סביבת עבודה לאנשי טיפול וחינוך
            </div>
            <h1 id="join-title">
              פחות תיעוד.
              <br />
              <span>יותר זמן לטיפול.</span>
            </h1>
            <p className="join-intro-copy">
              פותחים חשבון StepUp ומרכזים במקום אחד את תיקי המטופלים, המפגשים והמסמכים המקצועיים.
            </p>
            <SignupPlanCopy />
            <div className="join-intro-note">
              <div className="join-note-icon"><Sparkles size={18} aria-hidden="true" /></div>
              <p>לאחר ההרשמה יש לאמת את כתובת האימייל כדי להתחיל לעבוד.</p>
            </div>
            <div className="join-orbit-art" aria-hidden="true">
              <span className="join-orbit join-orbit-one" />
              <span className="join-orbit join-orbit-two" />
              <span className="join-orbit join-orbit-three" />
              <span className="join-orbit-center"><BrandMark className="h-10 w-10" /></span>
              <span className="join-orbit-spark join-orbit-spark-a" />
              <span className="join-orbit-spark join-orbit-spark-b" />
            </div>
            <div className="join-intro-footer">
              <ShieldCheck size={17} aria-hidden="true" />
              <span>פרטיות המידע שלך חשובה לנו</span>
            </div>
          </section>

          <section className="join-form-column" aria-label="טופס הרשמה">
            <div className="join-mobile-heading">
              <div className="join-eyebrow">
                <span className="join-eyebrow-dot" />
                הצטרפות ל-StepUp
              </div>
              <h1>
                פחות תיעוד.
                <br />
                יותר זמן לטיפול.
              </h1>
              <p>ניהול מטופלים, מפגשים ומסמכים מקצועיים במקום אחד.</p>
            </div>

            {sent ? (
              <Card className="join-form-card join-success-card">
                <CardContent className="p-6 sm:p-8">
                  <div className="join-success-mark"><Check size={27} strokeWidth={2.4} aria-hidden="true" /></div>
                  <p className="join-step-label">נדרש אימות אימייל</p>
                  <h2 className="join-form-title">בדקו את תיבת הדואר</h2>
                  <p className="join-success-copy">
                    {confirmationEmailPending
                      ? <>החשבון נוצר, אך לא הצלחנו לאשר את שליחת קישור האימות אל <bdi dir="ltr">{email}</bdi>. אפשר לבקש שליחה מחדש.</>
                      : <>שלחנו קישור אימות אל <bdi dir="ltr">{email}</bdi>.</>}
                    {" "}יש לפתוח אותו לפני הכניסה לחשבון.
                    אחרי האימות תוכלו להיכנס מיד — אין צורך באישור נוסף. אם ההודעה לא הגיעה, בדקו גם בתיקיית הספאם.
                    כדי למנוע הודעות כפולות, אפשר לבקש קישור נוסף לאחר ההמתנה. החשבון החינמי כולל עד {DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים ללא הגבלת זמן.
                  </p>
                  <Button
                    type="button"
                    data-testid="button-resend-confirmation"
                    variant="outline"
                    className="mt-5 h-12 w-full"
                    onClick={handleResendConfirmation}
                    disabled={resendLoading || resendCooldown > 0}
                    aria-busy={resendLoading}
                  >
                    {resendLoading ? (
                      <span className="inline-flex items-center justify-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        שולחים...
                      </span>
                    ) : resendCooldown > 0 ? (
                      `אפשר לשלוח שוב בעוד ${resendCooldown} שניות`
                    ) : (
                      "שליחת קישור אימות מחדש"
                    )}
                  </Button>
                  {resendMessage && (
                    <p
                      className={`mt-3 text-sm ${resendMessage.kind === "success" ? "text-emerald-700" : "text-destructive"}`}
                      role={resendMessage.kind === "success" ? "status" : "alert"}
                      data-testid={`resend-${resendMessage.kind}`}
                    >
                      {resendMessage.text}
                    </p>
                  )}
                  <Button
                    data-testid="button-success-login"
                    className="join-submit mt-6 h-12 w-full"
                    onClick={() => navigate("/auth")}
                  >
                    מעבר לכניסה לאחר האימות <ArrowLeft size={17} aria-hidden="true" />
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <Card className="join-form-card">
                <CardContent className="p-5 sm:p-8">
                  <div className="join-card-heading">
                    <div>
                      <p className="join-step-label">4 פרטים לפתיחת חשבון</p>
                      <h2 className="join-form-title">פתיחת חשבון</h2>
                      <p className="join-card-subtitle">שם, אימייל, מקצוע וסיסמה נדרשים. טלפון ועדכוני שירות הם רשות.</p>
                    </div>
                    <div className="join-lock-mark" aria-hidden="true"><LockKeyhole size={19} /></div>
                  </div>

                  <form
                    onSubmit={handleSubmit}
                    noValidate
                    className="join-form"
                  >
                    <div className="join-field">
                      <Label htmlFor="join-full-name">שם מלא</Label>
                      <Input
                        id="join-full-name"
                        name="full_name"
                        data-testid="input-full-name"
                        value={fullName}
                        onChange={(event) => {
                          setFullName(event.target.value);
                          clearFieldError("fullName");
                        }}
                        required
                        autoComplete="name"
                        className="join-input"
                        aria-invalid={Boolean(fieldErrors.fullName)}
                        aria-describedby={fieldErrors.fullName ? "join-full-name-error" : undefined}
                      />
                      {fieldErrors.fullName && (
                        <p id="join-full-name-error" data-testid="error-full-name" className="join-field-error" role="alert">
                          {fieldErrors.fullName}
                        </p>
                      )}
                    </div>

                    <div className="join-field">
                      <Label htmlFor="join-email">אימייל לכניסה</Label>
                      <Input
                        id="join-email"
                        name="email"
                        data-testid="input-email"
                        type="email"
                        value={email}
                        onChange={(event) => {
                          setEmail(event.target.value);
                          clearFieldError("email");
                        }}
                        required
                        autoComplete="username"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        inputMode="email"
                        dir="ltr"
                        className="join-input join-ltr-input"
                        placeholder="name@example.com"
                        aria-invalid={Boolean(fieldErrors.email)}
                        aria-describedby={fieldErrors.email ? "join-email-error" : undefined}
                      />
                      {fieldErrors.email && (
                        <p id="join-email-error" data-testid="error-email" className="join-field-error" role="alert">
                          {fieldErrors.email}
                        </p>
                      )}
                    </div>

                    <div className="join-field">
                      <Label htmlFor="join-phone">מספר טלפון <span className="font-normal text-slate-500">(רשות)</span></Label>
                      <Input
                        id="join-phone"
                        name="phone"
                        data-testid="input-phone"
                        type="tel"
                        value={phone}
                        onChange={(event) => {
                          setPhone(event.target.value);
                          clearFieldError("phone");
                        }}
                        autoComplete="tel"
                        inputMode="tel"
                        dir="ltr"
                        className="join-input join-ltr-input"
                        placeholder="050-1234567"
                        aria-invalid={Boolean(fieldErrors.phone)}
                        aria-describedby={fieldErrors.phone ? "join-phone-error" : "join-phone-hint"}
                      />
                      {fieldErrors.phone ? (
                        <p id="join-phone-error" data-testid="error-phone" className="join-field-error" role="alert">
                          {fieldErrors.phone}
                        </p>
                      ) : (
                        <p id="join-phone-hint" className="join-field-hint">אפשר להוסיף מספר ישראלי או בינלאומי בפורמט ‎+972.</p>
                      )}
                    </div>

                    <div className="join-field">
                      <Label id="join-profession-label">מקצוע</Label>
                      <Select
                        value={profession}
                        onValueChange={(value) => {
                          setProfession(value);
                          clearFieldError("profession");
                        }}
                      >
                        <SelectTrigger
                          data-testid="select-profession"
                          aria-labelledby="join-profession-label"
                          aria-required="true"
                          aria-invalid={Boolean(fieldErrors.profession)}
                          aria-describedby={fieldErrors.profession ? "join-profession-error" : undefined}
                          className="join-input join-select-trigger"
                        >
                          <SelectValue placeholder="בחירת תחום העיסוק" />
                        </SelectTrigger>
                        <SelectContent>
                          {SELF_SIGNUP_PROFESSION_LABELS.map((label) => (
                            <SelectItem key={label} value={label}>
                              {label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {profession === "גננת" && (
                        <p className="join-field-hint" data-testid="kindergarten-signup-note">
                          ההרשמה יוצרת חשבון אישי בלבד. שיוך לגן או לבית ספר והגדרת גננת נעשים בנפרד דרך מנהל/ת הארגון.
                        </p>
                      )}
                      {fieldErrors.profession && (
                        <p id="join-profession-error" data-testid="error-profession" className="join-field-error" role="alert">
                          {fieldErrors.profession}
                        </p>
                      )}
                    </div>

                    <div className="join-field">
                      <Label htmlFor="join-password">סיסמה</Label>
                      <div className="join-password-wrap">
                        <Input
                          id="join-password"
                          name="password"
                          data-testid="input-password"
                          type={passwordVisible ? "text" : "password"}
                          value={password}
                          onChange={(event) => {
                            setPassword(event.target.value);
                            clearFieldError("password");
                          }}
                          required
                          minLength={8}
                          dir="ltr"
                          className="join-input join-ltr-input join-password-input"
                          autoComplete="new-password"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          aria-invalid={Boolean(fieldErrors.password)}
                          aria-describedby={fieldErrors.password ? "join-password-error" : "join-password-hint"}
                        />
                        <button
                          type="button"
                          data-testid="button-toggle-password"
                          className="join-password-toggle"
                          onClick={() => setPasswordVisible((visible) => !visible)}
                          aria-label={passwordVisible ? "הסתרת סיסמה" : "הצגת סיסמה"}
                          aria-pressed={passwordVisible}
                        >
                          {passwordVisible
                            ? <EyeOff size={18} aria-hidden="true" />
                            : <Eye size={18} aria-hidden="true" />}
                        </button>
                      </div>
                      {fieldErrors.password ? (
                        <p id="join-password-error" data-testid="error-password" className="join-field-error" role="alert">
                          {fieldErrors.password}
                        </p>
                      ) : (
                        <p id="join-password-hint" className="join-field-hint">לפחות 8 תווים</p>
                      )}
                    </div>

                    <div className="join-trust-strip">
                      <div className="join-trust-icon"><ShieldCheck size={18} aria-hidden="true" /></div>
                      <div className="join-trust-text">
                        <strong>ללא כרטיס אשראי</strong>
                        <span>חשבון חינמי קבוע לעד {DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים.</span>
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-slate-700">
                      <Checkbox
                        checked={serviceUpdatesConsent}
                        onCheckedChange={(checked) => setServiceUpdatesConsent(checked === true)}
                        data-testid="checkbox-service-updates-consent"
                        aria-label="אני מסכים/ה לקבל עדכוני שירות מ-StepUp בוואטסאפ או ב-SMS"
                        className="mt-1"
                      />
                      <span>אני מסכים/ה ש-StepUp תשלח לי הודעות שירות ועדכונים על האפליקציה בוואטסאפ או ב-SMS. אפשר לשנות או לבטל את ההסכמה בהגדרות הפרופיל.</span>
                    </label>

                    <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-slate-700">
                      <Checkbox
                        checked={emailMarketingConsent}
                        onCheckedChange={(checked) => setEmailMarketingConsent(checked === true)}
                        data-testid="checkbox-email-marketing-consent"
                        aria-label="אני מסכים/ה לקבל עדכונים במייל על חידושים ויכולות ב-STEPUP"
                        className="mt-1"
                      />
                      <span>
                        אני מסכים/ה לקבל עדכונים במייל על חידושים ויכולות ב-STEPUP.
                        <span className="mt-0.5 block text-xs text-slate-500">
                          הבחירה אופציונלית ונפרדת מהודעות שירות בוואטסאפ או ב-SMS. אפשר לבטל בכל עת.
                        </span>
                      </span>
                    </label>

                    <Button
                      type="submit"
                      data-testid="button-submit"
                      className="join-submit h-12 w-full"
                      disabled={loading}
                      aria-busy={loading}
                    >
                      {loading ? (
                        <span className="inline-flex items-center justify-center gap-2">
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          {signupTakingLonger ? "מסיימים את פתיחת החשבון..." : "פותחים חשבון..."}
                        </span>
                      ) : (
                        <>פתיחת חשבון <ArrowLeft size={17} aria-hidden="true" /></>
                      )}
                    </Button>
                    {existingAccountNotice && (
                      <div
                        role="alert"
                        data-testid="signup-existing-account"
                        className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
                      >
                        <p className="font-semibold">ייתכן שכבר נוצר חשבון לכתובת הזו.</p>
                        <p className="mt-1">
                          כבר יש לכם חשבון?{" "}
                          <Link to="/auth" className="font-bold underline" data-testid="link-existing-account-login">
                            התחברו כאן
                          </Link>{" "}
                          או{" "}
                          <Link to="/auth?mode=reset" className="font-bold underline" data-testid="link-existing-account-reset">
                            אפסו סיסמה
                          </Link>
                          .
                        </p>
                      </div>
                    )}
                    {loading && signupTakingLonger && (
                      <p className="text-center text-sm text-muted-foreground" role="status" data-testid="signup-slow-status">
                        הבקשה מתעכבת מעט. אין צורך ללחוץ שוב — נמשיך בתהליך ונעדכן כאן.
                      </p>
                    )}
                  </form>

                  <p className="join-privacy-copy">
                    בהרשמה, אפשר לקרוא על אופן הטיפול במידע ב{" "}
                    <button
                      type="button"
                      data-testid="link-privacy"
                      className="join-inline-link"
                      onClick={() => navigate("/privacy")}
                    >
                      מרכז הפרטיות
                    </button>
                    .
                  </p>
                </CardContent>
              </Card>
            )}
          </section>

          <div className="join-form-support">
            <p className="join-anonymity-copy">
              אפשר להשתמש עבור המטופל בשם בדוי או בראשי תיבות, בהתאם לנהלים שלך.
            </p>
            <div className="join-help">
              <span>צריכים עזרה?</span>
              <AdminWhatsAppHelp variant="link" preset="support" />
            </div>
          </div>
        </div>

        <footer className="join-footer">
          <span>StepUp</span>
          <span>מרחב עבודה לאנשי מקצוע</span>
        </footer>
      </div>
    </main>
  );
};

export default Join;
