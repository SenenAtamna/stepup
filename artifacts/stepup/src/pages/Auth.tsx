"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

import { Lock, CreditCard, WifiOff, Eye, EyeOff, Loader2 } from 'lucide-react';
import { BrandMark, StepUpWordmark } from "@/components/BrandMark";
import PageLoader from "@/components/PageLoader";
import { showSuccess, showError } from '@/utils/toast';
import { supabase } from '@/lib/supabase';
import { isConnectionError, DB_WAKING_UP_MSG } from '@/utils/db-error';
import { isSubscriptionBlocked, SUBSCRIPTION_INACTIVE_MESSAGE } from '@/lib/subscription';
import { AdminWhatsAppHelp } from '@/components/AdminWhatsAppHelp';
import {
  clearAuthCallbackUrl,
  getAuthCallbackHashParams,
} from '@/lib/auth-callback';
import { captureCampaignAttribution, trackCampaignEvent } from '@/lib/analytics';
import { reportAuthClientError } from '@/lib/auth-telemetry';
import { queuePostVerificationInstallGuide } from "@/lib/pwa-install";

function parseIdLoginSession(
  payload: unknown,
): { access_token: string; refresh_token: string } | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  if (typeof record.access_token !== "string" || typeof record.refresh_token !== "string") {
    return null;
  }
  return {
    access_token: record.access_token,
    refresh_token: record.refresh_token,
  };
}

function parseSignupVerificationResponse(
  payload: unknown,
): { status: "verified" | "already_verified"; email: string } | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  if (
    (record.status !== "verified" && record.status !== "already_verified") ||
    typeof record.email !== "string"
  ) {
    return null;
  }
  return { status: record.status, email: record.email };
}

const Auth = () => {
  const [isLoading, setIsLoading] = useState(true);
  const [showForgotPassword, setShowForgotPassword] = useState(
    () => new URLSearchParams(window.location.search).get("mode") === "reset",
  );
  const [setPasswordMode, setSetPasswordMode] = useState(false);
  const [passwordSessionReady, setPasswordSessionReady] = useState(false);
  const [passwordLinkError, setPasswordLinkError] = useState("");
  // Kept separate from loginFormError so typing or password-manager autofill in
  // the login fields never hides the verification-link failure or its resend
  // button. Cleared only by a real login submission or a verified link.
  const [signupVerificationError, setSignupVerificationError] = useState("");
  const [signupVerificationSuccessMessage, setSignupVerificationSuccessMessage] = useState("");
  const [serviceDown, setServiceDown] = useState(false);
  const [loginFormError, setLoginFormError] = useState("");
  const [loginInvalidCredentials, setLoginInvalidCredentials] = useState(false);
  const [resendIdentifier, setResendIdentifier] = useState("");
  const [resendStatus, setResendStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [resetRequestSent, setResetRequestSent] = useState(false);
  const [resetRequestMessage, setResetRequestMessage] = useState("");
  const [resetCooldown, setResetCooldown] = useState(0);
  const [loginPasswordVisible, setLoginPasswordVisible] = useState(false);
  const [newPasswordVisible, setNewPasswordVisible] = useState(false);
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false);
  const [isVerifyingSignup, setIsVerifyingSignup] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const callbackType = params.get("type");
    const isSignupCallback = callbackType === "signup" || callbackType === "magiclink";
    const hashParams = getAuthCallbackHashParams(window.location.hash);
    return Boolean(
      hashParams.get("verify_token") ||
        params.get("verify_token") ||
        (isSignupCallback &&
          (hashParams.get("token_hash") ||
            params.get("token_hash") ||
            params.get("code"))),
    );
  });
  const verifiedCallbackSessionRef = useRef(false);
  const callbackGuardRequiredRef = useRef(false);
  
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const navigate = useNavigate();
  const requestedReturnTo = new URLSearchParams(window.location.search).get("returnTo");
  const returnTo = requestedReturnTo?.startsWith("/") && !requestedReturnTo.startsWith("//")
    ? requestedReturnTo
    : "/dashboard";
  const redirectToReturnPath = () => {
    const isSchoolClinicPath =
      returnTo === "/stepup-school-clinic" ||
      returnTo.startsWith("/stepup-school-clinic/");

    if (isSchoolClinicPath) {
      // School Clinic is a separate path-routed artifact. A React Router
      // navigation would keep the main StepUp SPA mounted and render its
      // NotFound route instead of handing the request to that artifact.
      window.location.assign(returnTo);
      return;
    }

    navigate(returnTo, { replace: true });
  };

  /** Polls the API deep health endpoint to detect if the DB is reachable. */
  const checkServiceHealth = async () => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}api/healthz/db`, {
        signal: AbortSignal.timeout(6000),
      });
      if (res.status === 503) {
        setServiceDown(true);
      } else {
        setServiceDown(false);
      }
    } catch {
      // Network failure before reaching the server — flag as down.
      setServiceDown(true);
    }
  };

  useEffect(() => {
    if (resetCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResetCooldown((remaining) => Math.max(0, remaining - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resetCooldown > 0]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const callbackType = params.get("type");
    const signupOtpType =
      callbackType === "magiclink" || params.get("otp_type") === "magiclink"
        ? "magiclink"
        : "signup";
    const hashParams = getAuthCallbackHashParams(window.location.hash);
    const signupVerifyToken = hashParams.get("verify_token") || params.get("verify_token");
    const signupCallback =
      callbackType === "signup" || callbackType === "magiclink" || Boolean(signupVerifyToken);
    // New emails carry token_hash in the query (fragments can be dropped by
    // mail clients and iOS handlers); older emails used the fragment.
    const callbackTokenHash = hashParams.get("token_hash") || params.get("token_hash");
    const recoveryTokenHash = callbackType === "recovery" ? callbackTokenHash : null;
    const signupTokenHash = signupCallback ? callbackTokenHash : null;
    const callbackCode = params.get("code");
    const callbackErrorCode = params.get("error_code") || hashParams.get("error_code");
    const rootRecoveryError = !callbackType && callbackErrorCode === "otp_expired";
    const inviteOrRecovery =
      callbackType === "recovery" || callbackType === "invite" || rootRecoveryError;
    const hasDirectSessionTokens = Boolean(
      hashParams.get("access_token") && hashParams.get("refresh_token"),
    );
    const callbackMode =
      inviteOrRecovery || signupCallback || callbackErrorCode === "otp_expired";

    captureCampaignAttribution();
    callbackGuardRequiredRef.current = inviteOrRecovery;
    verifiedCallbackSessionRef.current = false;
    // Capture all callback parameters before removing one-time credentials.
    clearAuthCallbackUrl();

    if (inviteOrRecovery) setSetPasswordMode(true);

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (callbackMode) {
        if (event === "PASSWORD_RECOVERY" && session && callbackType === "recovery") {
          verifiedCallbackSessionRef.current = true;
          setPasswordSessionReady(true);
          setPasswordLinkError("");
        } else if (
          event === "SIGNED_IN" &&
          session &&
          hasDirectSessionTokens &&
          inviteOrRecovery &&
          session.access_token === hashParams.get("access_token")
        ) {
          verifiedCallbackSessionRef.current = true;
          setPasswordSessionReady(true);
          setPasswordLinkError("");
        }
        return;
      }
      if (event === "PASSWORD_RECOVERY") setSetPasswordMode(true);
    });

    const checkSession = async () => {
      try {
        let session = (await supabase.auth.getSession()).data.session;
        let signupCallbackVerified = false;
        if (recoveryTokenHash) {
          setPasswordSessionReady(false);
          verifiedCallbackSessionRef.current = false;
          const { data, error } = await supabase.auth.verifyOtp({
            type: "recovery",
            token_hash: recoveryTokenHash,
          });
          if (error) reportAuthClientError("recovery_verify", error);
          if (error || !data.session) {
            throw error || new Error("Recovery link did not create a session");
          }
          session = data.session;
          verifiedCallbackSessionRef.current = true;
          setPasswordSessionReady(true);
          setPasswordLinkError("");
        } else if (signupVerifyToken) {
          const response = await fetch(`${import.meta.env.BASE_URL}api/auth/verify-signup`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: signupVerifyToken }),
            signal: AbortSignal.timeout(10_000),
          });
          const result = parseSignupVerificationResponse(
            await response.json().catch(() => null),
          );
          if (!response.ok || !result) {
            const error = new Error("Signup verification failed");
            Object.assign(error, {
              code: response.status === 400 ? "token_expired_or_used" : "unknown",
              status: response.status,
            });
            throw error;
          }
          const verifiedEmail = result.email.trim();
          if (!verifiedEmail) throw new Error("Signup verification response missing email");
          if (
            session?.user &&
            typeof session.user.email === "string" &&
            session.user.email.trim().toLowerCase() === verifiedEmail.toLowerCase()
          ) {
            setSignupVerificationSuccessMessage("");
            setSignupVerificationError("");
            const redirected = await checkAdminAndRedirect(session.user, { welcome: true });
            if (redirected) queuePostVerificationInstallGuide(returnTo);
            if (!redirected) setIsVerifyingSignup(false);
            return;
          }
          if (session) await supabase.auth.signOut();
          setId(verifiedEmail);
          setPassword("");
          setSignupVerificationError("");
          setSignupVerificationSuccessMessage(
            "כתובת האימייל אומתה בהצלחה! הזינו את הסיסמה שבחרתם כדי להיכנס לחשבון.",
          );
          queuePostVerificationInstallGuide(returnTo);
        } else if (signupTokenHash) {
          const { data, error } = await supabase.auth.verifyOtp({
            type: signupOtpType,
            token_hash: signupTokenHash,
          });
          if (error) reportAuthClientError("signup_verify", error);
          if (error || !data.session) {
            throw error || new Error("Signup verification link did not create a session");
          }
          session = data.session;
          setSignupVerificationError("");
          signupCallbackVerified = true;
        }

        // A PKCE callback is proof only after Supabase exchanges its one-time code.
        if (callbackCode && !signupVerifyToken) {
          const { data, error } = await supabase.auth.exchangeCodeForSession(callbackCode);
          if (error || !data.session) throw error || new Error("Auth callback exchange failed");
          session = data.session;
          if (inviteOrRecovery) {
            verifiedCallbackSessionRef.current = true;
            setPasswordSessionReady(true);
            setPasswordLinkError("");
          }
          if (signupCallback) {
            setSignupVerificationError("");
            signupCallbackVerified = true;
          }
        } else if (
          hasDirectSessionTokens &&
          session &&
          session.access_token === hashParams.get("access_token") &&
          inviteOrRecovery
        ) {
          // Supabase parsed the callback's explicit access/refresh token pair.
          verifiedCallbackSessionRef.current = true;
          setPasswordSessionReady(true);
          setPasswordLinkError("");
        }
        if (
          signupCallback &&
          !signupVerifyToken &&
          hasDirectSessionTokens &&
          session &&
          session.access_token === hashParams.get("access_token")
        ) {
          signupCallbackVerified = true;
          setSignupVerificationError("");
        }

        if (inviteOrRecovery && !verifiedCallbackSessionRef.current) {
          setPasswordSessionReady(false);
          setPasswordLinkError(
            callbackErrorCode === "otp_expired" || recoveryTokenHash
              ? "קישור איפוס הסיסמה כבר נוצל או שפג תוקפו."
              : callbackType === "recovery" || rootRecoveryError
                ? "קישור איפוס הסיסמה אינו תקף או שכבר נוצל."
                : "קישור ההזמנה אינו תקף או שכבר נוצל. בקשו קישור חדש ממנהל המערכת.",
          );
        }
        if (
          signupCallback &&
          !signupVerifyToken &&
          (callbackErrorCode === "otp_expired" ||
            (!signupTokenHash && !callbackCode && !hasDirectSessionTokens))
        ) {
          setIsVerifyingSignup(false);
          setSignupVerificationError(
            "קישור האימות כבר נוצל או שפג תוקפו — אם כבר אימתם את החשבון אפשר להתחבר, או לשלוח קישור אימות חדש.",
          );
        }
        if (signupCallbackVerified && session?.user) {
          const redirected = await checkAdminAndRedirect(session.user, { welcome: true });
          if (redirected) queuePostVerificationInstallGuide(returnTo);
          if (!redirected) setIsVerifyingSignup(false);
          return;
        }
        if (session?.user && !callbackMode) {
          if (session.user.user_metadata?.must_change_password === true) {
            setSetPasswordMode(true);
            setPasswordSessionReady(true);
            setIsLoading(false);
            return;
          }
          await checkAdminAndRedirect(session.user);
          return;
        }
      } catch (e) {
        if (inviteOrRecovery) {
          verifiedCallbackSessionRef.current = false;
          setPasswordSessionReady(false);
          setPasswordLinkError(
            callbackType === "recovery" || rootRecoveryError
              ? "קישור איפוס הסיסמה כבר נוצל או שפג תוקפו."
              : "קישור ההזמנה אינו תקף או שכבר נוצל. בקשו קישור חדש ממנהל המערכת.",
          );
        }
        if (signupCallback) {
          setIsVerifyingSignup(false);
          if (signupVerifyToken) reportAuthClientError("signup_verify", e);
          setSignupVerificationError(
            "קישור האימות כבר נוצל או שפג תוקפו — אם כבר אימתם את החשבון אפשר להתחבר, או לשלוח קישור אימות חדש.",
          );
        }
        if (import.meta.env.DEV) {
          console.error("[Auth] Session check failed");
        }
        if (isConnectionError(e)) setServiceDown(true);
      }
      if (signupCallback) setIsVerifyingSignup(false);
      setIsLoading(false);
    };
    void checkSession();

    checkServiceHealth();
    return () => subscription.unsubscribe();
  }, []);

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (callbackGuardRequiredRef.current && !verifiedCallbackSessionRef.current) {
      setPasswordSessionReady(false);
      setPasswordLinkError("קישור איפוס הסיסמה כבר נוצל או שפג תוקפו.");
      return;
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      verifiedCallbackSessionRef.current = false;
      setPasswordSessionReady(false);
      setPasswordLinkError("קישור ההזמנה אינו תקף או שכבר נוצל. בקשו ממנהל המערכת לשלוח הזמנה חדשה.");
      return;
    }
    if (newPassword.length < 8) {
      showError("הסיסמה חייבת להכיל לפחות 8 תווים");
      return;
    }
    if (newPassword !== confirmPassword) {
      showError("הסיסמאות אינן תואמות");
      return;
    }
    setIsLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
        data: { must_change_password: false },
      });
      if (error) {
        showError(/session/i.test(error.message)
          ? "קישור ההזמנה אינו תקף או שכבר נוצל. בקשו הזמנה חדשה."
          : error.message);
        setIsLoading(false);
        return;
      }
      verifiedCallbackSessionRef.current = false;
      callbackGuardRequiredRef.current = false;
      const currentUrl = new URL(window.location.href);
      if (currentUrl.searchParams.get("type") === "recovery" || currentUrl.searchParams.get("type") === "invite") {
        currentUrl.searchParams.delete("type");
        window.history.replaceState(
          null,
          document.title,
          `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`,
        );
      }
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await checkAdminAndRedirect(user, { welcome: true });
      } else {
        showSuccess("הסיסמה הוגדרה. אפשר להתחבר.");
        setSetPasswordMode(false);
        setIsLoading(false);
      }
    } catch (err: any) {
      showError(err.message || "שגיאה בהגדרת סיסמה");
      setIsLoading(false);
    }
  };

  const checkAdminAndRedirect = async (user: any, options?: { welcome?: boolean }) => {
    try {
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("is_admin, full_name, subscription_status, subscription_expires_at, payment_exempt")
        .eq("id", user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      // FAIL CLOSED: a missing profile row means the entitlement cannot be
      // verified — do not admit the user to the dashboard.
      if (!profile) {
        if (import.meta.env.DEV) {
          console.error("[Auth] Profile verification failed closed");
        }
        await supabase.auth.signOut();
        showError("לא ניתן לאמת את סטטוס החשבון. אנא פנה למנהל המערכת.");
        setIsLoading(false);
        return false;
      }

      // Authorization derives ONLY from the server-controlled profiles.is_admin
      // (user_metadata is client-editable and must never grant exemptions).
      const isAdmin = profile?.is_admin === true;

      if (!isAdmin && profile && isSubscriptionBlocked(
        profile.subscription_status,
        profile.payment_exempt,
        profile.subscription_expires_at,
      )) {
        await supabase.auth.signOut();
        showError(SUBSCRIPTION_INACTIVE_MESSAGE);
        setIsLoading(false);
        return false;
      }

      if (options?.welcome) {
        showSuccess("ברוך הבא!");
      }
      redirectToReturnPath();
      return true;
    } catch (e) {
      // FAIL CLOSED: if the subscription/profile check cannot be completed we
      // do NOT let the user through to the dashboard — they stay on /auth.
      if (import.meta.env.DEV) {
        console.error("[Auth] Profile/subscription check failed");
      }
      showError(
        isConnectionError(e)
          ? DB_WAKING_UP_MSG
          : "לא ניתן לאמת את סטטוס החשבון כרגע. אנא נסה שוב.",
      );
      setIsLoading(false);
      return false;
    }
  };

  const requiresPasswordChange = (user: any) =>
    user?.user_metadata?.must_change_password === true;

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // iOS/Safari password autofill can fill the DOM without firing React
    // change events, so the submitted form values take precedence.
    const formData = new FormData(e.currentTarget);
    const submittedId = formData.get("username");
    const submittedPassword = formData.get("password");
    const loginId = typeof submittedId === "string" && submittedId ? submittedId : id;
    const loginPassword =
      typeof submittedPassword === "string" && submittedPassword ? submittedPassword : password;
    if (loginId !== id) setId(loginId);
    if (loginPassword !== password) setPassword(loginPassword);
    const identifier = loginId.trim();
    const normalizedEmail = identifier.toLowerCase();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(normalizedEmail);
    const isIdentityNumber = /^\d{5,9}$/u.test(identifier);
    if (!isEmail && !isIdentityNumber) {
      setLoginFormError("יש להתחבר עם כתובת האימייל שאיתה נרשמתם (או מספר זהות לחשבונות ארגוניים).");
      setResendIdentifier("");
      return;
    }

    setIsLoading(true);
    setLoginFormError("");
    setLoginInvalidCredentials(false);
    setSignupVerificationError("");
    setResendIdentifier("");
    setResendStatus("idle");
    trackCampaignEvent("login_started", { location: "auth_form" });

    try {
      let user: Awaited<ReturnType<typeof supabase.auth.getUser>>["data"]["user"] = null;
      let loginErrorMessage = "";
      let emailUnconfirmed = false;
      if (isEmail) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          // Passwords are exact values. Do not trim spaces that may be part of
          // the initial or permanent password.
          password: loginPassword,
        });
        if (error) reportAuthClientError("email_login", error);
        user = data.user;
        loginErrorMessage = error?.message || "";
        emailUnconfirmed = error?.code === "email_not_confirmed" ||
          /email not confirmed/iu.test(loginErrorMessage);
      } else {
        const response = await fetch(`${import.meta.env.BASE_URL}api/auth/id-login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idNumber: identifier, password: loginPassword }),
          signal: AbortSignal.timeout(10_000),
        });
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          const result = payload && typeof payload === "object"
            ? payload as { error?: unknown; code?: unknown }
            : {};
          emailUnconfirmed = result.code === "email_not_confirmed";
          loginErrorMessage =
            typeof result.error === "string" ? result.error : "פרטי הכניסה אינם תקינים";
        } else {
          const sessionTokens = parseIdLoginSession(payload);
          if (!sessionTokens) {
            loginErrorMessage = "לא ניתן להתחבר כרגע. נסו שוב מאוחר יותר.";
          } else {
            const { data, error } = await supabase.auth.setSession({
              access_token: sessionTokens.access_token,
              refresh_token: sessionTokens.refresh_token,
            });
            if (error) loginErrorMessage = error.message;
            else user = data.user;
          }
        }
      }

      if (loginErrorMessage) {
        trackCampaignEvent("login_failed", { reason: "invalid_or_rejected" });
        if (emailUnconfirmed) {
          setLoginFormError("כתובת האימייל עדיין לא אומתה — אשרו את הקישור שנשלח למייל כדי להתחבר.");
          setResendIdentifier(identifier);
        } else if (/פרטי הכניסה אינם תקינים|invalid login credentials/iu.test(loginErrorMessage)) {
          setLoginFormError("פרטי הכניסה שגויים. בדקו את מספר הזהות או האימייל והסיסמה.");
          setLoginInvalidCredentials(true);
        } else if (isConnectionError(new Error(loginErrorMessage))) {
          setServiceDown(true);
          showError(DB_WAKING_UP_MSG);
        } else {
          showError("לא ניתן להתחבר כרגע. נסו שוב מאוחר יותר.");
        }
        setIsLoading(false);
        return;
      }

      if (user) {
        if (requiresPasswordChange(user)) {
          trackCampaignEvent("login_completed", { destination: "password_change" });
          setSetPasswordMode(true);
          setPasswordSessionReady(true);
          setIsLoading(false);
          return;
        }
        const redirected = await checkAdminAndRedirect(user, { welcome: true });
        if (redirected) {
          trackCampaignEvent("login_completed", { destination: returnTo === "/dashboard" ? "dashboard" : "requested_route" });
        }
      } else {
        trackCampaignEvent("login_completed", { destination: returnTo === "/dashboard" ? "dashboard" : "requested_route" });
        showSuccess("ברוך הבא!");
        redirectToReturnPath();
      }
    } catch (err: unknown) {
      trackCampaignEvent("login_failed", { reason: "unexpected_error" });
      if (import.meta.env.DEV) {
        console.error("[Auth] Login failed unexpectedly");
      }
      if (isConnectionError(err)) {
        setServiceDown(true);
        showError(DB_WAKING_UP_MSG);
      } else {
        showError("לא ניתן להתחבר כרגע. בדקו את החיבור ונסו שוב.");
      }
      setIsLoading(false);
    }
  };

  const handleResendVerification = async () => {
    const identifier = resendIdentifier || id.trim();
    if (!identifier) {
      showError("הזינו את כתובת האימייל או מספר הזהות כדי לשלוח קישור אימות.");
      return;
    }
    if (resendStatus === "sending") return;
    setResendStatus("sending");
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}api/resend-confirmation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        throw new Error("confirmation_resend_failed");
      }
      setResendStatus("sent");
      showSuccess("אם החשבון עדיין ממתין לאימות, נשלח אליו קישור חדש. בדקו גם בתיקיית הספאם.");
    } catch {
      setResendStatus("idle");
      showError("לא הצלחנו לשלוח קישור אימות כרגע. נסו שוב מאוחר יותר.");
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resetCooldown > 0) return;
    const identifier = id.trim();
    const normalizedEmail = identifier.toLowerCase();
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(normalizedEmail) &&
      !/^\d{5,9}$/u.test(identifier)
    ) {
      showError("יש להזין כתובת אימייל תקינה או מספר זהות בן 5 עד 9 ספרות.");
      return;
    }
    setIsLoading(true);
    setResetRequestSent(false);
    setResetRequestMessage("");
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}api/auth/password-reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(normalizedEmail) ? normalizedEmail : identifier }),
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 429) {
        const payload: unknown = await response.json().catch(() => null);
        const retryAfter =
          payload && typeof payload === "object" && "retryAfterSeconds" in payload &&
          typeof payload.retryAfterSeconds === "number"
            ? payload.retryAfterSeconds
            : Number(response.headers.get("Retry-After")) || 60;
        setResetCooldown(Math.max(1, Math.ceil(retryAfter)));
        setResetRequestMessage("נשלחו יותר מדי בקשות. אפשר לנסות שוב כשההמתנה תסתיים.");
        return;
      }
      if (!response.ok) {
        throw new Error("password_reset_request_failed");
      }
      setResetRequestSent(true);
      setResetCooldown(60);
      setResetRequestMessage("אם הפרטים מתאימים לחשבון, נשלח קישור לאיפוס הסיסמה. בדקו גם בתיקיית הספאם.");
      showSuccess("אם הפרטים מתאימים לחשבון, נשלח קישור לאיפוס הסיסמה. בדקו גם בתיקיית הספאם.");
    } catch (err: unknown) {
      if (isConnectionError(err)) {
        setServiceDown(true);
        showError(DB_WAKING_UP_MSG);
      } else {
        showError("לא הצלחנו לקבל את בקשת האיפוס כרגע. אפשר לנסות שוב.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (isVerifyingSignup) {
    return (
      <div
        className="min-h-screen flex items-center justify-center bg-slate-50 p-4"
        dir="rtl"
      >
        <Card className="w-full max-w-md border-none shadow-xl">
          <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
            <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin text-primary" />
            <p role="status" className="text-base font-semibold text-slate-800">
              מאמתים את כתובת האימייל שלך...
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isLoading && !id && !password) {
    return <PageLoader />;
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-3 md:p-4 font-sans" dir="rtl">
      <div className="w-full max-w-md space-y-6 md:space-y-8">
        {serviceDown && (
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <div className="space-y-0.5">
              <p className="font-bold">השירות אינו זמין כרגע</p>
              <p className="text-amber-700">
                ייתכן שמסד הנתונים מתעורר. אנא נסה שוב בעוד מספר דקות.
              </p>
            </div>
          </div>
        )}

        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <BrandMark className="h-16 w-16 rounded-2xl shadow-lg md:h-[4.5rem] md:w-[4.5rem]" />
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900">
            <StepUpWordmark className="text-2xl md:text-3xl" />
          </h1>
          <p className="text-sm md:text-base text-slate-500">ניהול טיפולים ומעקב חינוכי פשוט וחכם</p>
        </div>

        <Card className="border-none shadow-xl overflow-hidden">
          <div className="bg-primary/5 border-b border-slate-100 flex p-1">
            <button
              onClick={() => setShowForgotPassword(false)}
              className="flex-1 py-3 text-sm font-bold rounded-xl bg-white text-slate-900 shadow-sm"
            >
              כניסה
            </button>
            {/* Public self-signup is disabled — accounts are created by the
                admin only (Admin panel → AddUserDialog). To re-enable, restore
                the הרשמה tab button here and lift the admin-only restriction in
                api-server/src/routes/create-user.ts. */}
          </div>
          
          <CardContent className="space-y-4 md:space-y-6 pt-4 md:pt-6 p-4 md:p-6">
            {setPasswordMode ? (
              <form onSubmit={handleSetPassword} className="space-y-3 md:space-y-4">
                <div className="space-y-1 text-center">
                  <h3 className="text-lg font-bold text-slate-800">הגדרת סיסמה</h3>
                  <p className="text-xs text-slate-400">בחרו סיסמה חדשה לחשבון. הקישור חד-פעמי ומאובטח.</p>
                </div>
                {passwordLinkError && (
                  <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                    {passwordLinkError}
                    {!passwordSessionReady && (
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-3"
                        onClick={() => {
                          setSetPasswordMode(false);
                          setPasswordLinkError("");
                          setShowForgotPassword(true);
                          setResetRequestSent(false);
                        }}
                      >
                        בקש קישור איפוס חדש
                      </Button>
                    )}
                  </div>
                )}
                {passwordLinkError && !passwordSessionReady ? null : (
                <>
                <div className="space-y-2">
                  <Label htmlFor="new-password">סיסמה חדשה</Label>
                  <div className="relative">
                    <Input
                      id="new-password"
                      type={newPasswordVisible ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      minLength={8}
                      className="h-11 pl-11 pr-10"
                      autoComplete="new-password"
                      dir="ltr"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      className="absolute left-3 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center p-0 m-0"
                      aria-label={newPasswordVisible ? "הסתרת סיסמה חדשה" : "הצגת סיסמה חדשה"}
                      onClick={() => setNewPasswordVisible((visible) => !visible)}
                    >
                      {newPasswordVisible ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm-password">אימות סיסמה</Label>
                  <div className="relative">
                    <Input
                      id="confirm-password"
                      type={confirmPasswordVisible ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={8}
                      className="h-11 pl-11 pr-10"
                      autoComplete="new-password"
                      dir="ltr"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      className="absolute left-3 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center p-0 m-0"
                      aria-label={confirmPasswordVisible ? "הסתרת אימות סיסמה" : "הצגת אימות סיסמה"}
                      onClick={() => setConfirmPasswordVisible((visible) => !visible)}
                    >
                      {confirmPasswordVisible ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
                <Button type="submit" className="w-full h-11" disabled={isLoading || !passwordSessionReady}>
                  {isLoading ? "מאמתים את הקישור..." : "שמור סיסמה והיכנס"}
                </Button>
                </>
                )}
              </form>
            ) : showForgotPassword ? (
              <form onSubmit={handleForgotPassword} className="space-y-3 md:space-y-4">
                <div className="space-y-1 text-center">
                  <h3 className="text-lg font-bold text-slate-800">איפוס סיסמה</h3>
                  <p className="text-xs text-slate-400">איפוס סיסמה מתבצע באמצעות מספר הזהות או האימייל שלך</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="forgot-id">מספר זהות או אימייל</Label>
                  <div className="relative">
                    <CreditCard className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="forgot-id"
                      placeholder="הזן מספר זהות או אימייל"
                      className="pr-10 h-11"
                      value={id}
                      dir="ltr"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      onChange={(e) => {
                        setId(e.target.value);
                        setResetRequestSent(false);
                      }}
                      required
                    />
                  </div>
                </div>
                {resetRequestMessage && (
                  <p
                    role={resetRequestSent ? "status" : "alert"}
                    className={`rounded-lg p-3 text-sm ${resetRequestSent ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}
                  >
                    {resetRequestMessage}
                  </p>
                )}
                <div className="flex gap-2 pt-2">
                  <Button type="submit" className="flex-1 h-11" disabled={isLoading || resetCooldown > 0}>
                    {isLoading ? "שולח..." : resetCooldown > 0 ? `אפשר לשלוח שוב בעוד ${resetCooldown} שניות` : resetRequestSent ? "שלח שוב קישור" : "שלח קישור"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1 h-11"
                    onClick={() => setShowForgotPassword(false)}
                    disabled={isLoading}
                  >
                    ביטול
                  </Button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-3 md:space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="login-id" className="text-sm md:text-base">מספר זהות או אימייל</Label>
                  <p className="text-xs text-slate-500">
                    מנהל/ת ארגון מתחבר/ת באמצעות האימייל שהוגדר בעת יצירת הארגון.
                  </p>
                  <div className="relative">
                    <CreditCard className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="login-id"
                      name="username"
                      autoComplete="username"
                      placeholder="הזן מספר זהות או אימייל"
                      className="pr-10 h-11 text-sm md:text-base"
                      value={id}
                      dir="ltr"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      onChange={(e) => {
                        setId(e.target.value);
                        setLoginFormError("");
                        setLoginInvalidCredentials(false);
                        if (!signupVerificationError) {
                          setResendIdentifier("");
                          setResendStatus("idle");
                        }
                      }}
                      required
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <Label htmlFor="login-password" className="text-sm md:text-base">סיסמה</Label>
                    <button
                      type="button"
                      onClick={() => setShowForgotPassword(true)}
                      className="text-xs text-primary hover:underline font-bold"
                    >
                      שכחת סיסמה?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      id="login-password"
                      name="password"
                      type={loginPasswordVisible ? "text" : "password"}
                      placeholder="******"
                      className="pl-11 pr-10 h-11 text-sm md:text-base"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        // Never clears signupVerificationError: autofill fires
                        // change events before the user acts on the banner.
                        setLoginFormError("");
                        setLoginInvalidCredentials(false);
                        if (!signupVerificationError) {
                          setResendIdentifier("");
                          setResendStatus("idle");
                        }
                      }}
                      required
                      autoComplete="current-password"
                      dir="ltr"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      className="absolute left-3 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center p-0 m-0 text-slate-400"
                      aria-label={loginPasswordVisible ? "הסתרת סיסמה" : "הצגת סיסמה"}
                      onClick={() => setLoginPasswordVisible((visible) => !visible)}
                    >
                      {loginPasswordVisible ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
                {signupVerificationError && (
                  <div
                    role="alert"
                    data-testid="signup-verification-error"
                    className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
                  >
                    <p>{signupVerificationError}</p>
                    {!resendIdentifier && (
                      <div className="space-y-1">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-9"
                          disabled={resendStatus === "sending" || resendStatus === "sent"}
                          onClick={() => void handleResendVerification()}
                        >
                          {resendStatus === "sending"
                            ? "שולחים..."
                            : resendStatus === "sent"
                              ? "קישור אימות נשלח"
                              : "שלח שוב מייל אימות"}
                        </Button>
                        {resendStatus === "sent" && (
                          <p role="status" className="text-xs text-emerald-800">
                            אם החשבון עדיין ממתין לאימות, נשלח אליו קישור חדש. בדקו גם בתיקיית הספאם.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {signupVerificationSuccessMessage && (
                  <div
                    role="status"
                    data-testid="signup-verification-success"
                    className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
                  >
                    {signupVerificationSuccessMessage}
                  </div>
                )}
                {loginFormError && (
                  <div role="alert" className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    <p>{loginFormError}</p>
                    {loginInvalidCredentials && (
                      <button
                        type="button"
                        className="text-sm font-bold underline"
                        onClick={() => {
                          setShowForgotPassword(true);
                          setResetRequestSent(false);
                          setResetRequestMessage("");
                        }}
                      >
                        שכחת סיסמה? שלח קישור איפוס
                      </button>
                    )}
                    {resendIdentifier && (
                      <div className="space-y-1">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-9"
                          disabled={resendStatus === "sending" || resendStatus === "sent"}
                          onClick={() => void handleResendVerification()}
                        >
                          {resendStatus === "sending"
                            ? "שולחים..."
                            : resendStatus === "sent"
                              ? "קישור אימות נשלח"
                              : "שלח שוב מייל אימות"}
                        </Button>
                        {resendStatus === "sent" && (
                          <p role="status" className="text-xs text-emerald-800">
                            אם החשבון עדיין ממתין לאימות, נשלח אליו קישור חדש. בדקו גם בתיקיית הספאם.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
                <Button type="submit" className="w-full h-11 md:h-12 text-base md:text-lg" disabled={isLoading}>
                  {isLoading ? "מתחבר..." : "כניסה"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
        
        <p className="text-center text-slate-400 text-xs md:text-sm px-4">
          פלטפורמת StepUp פועלת בהתאם לתקנות אבטחת המידע הרפואי בישראל
        </p>
        {!setPasswordMode && (
          <div className="space-y-3">
            <p className="text-center text-sm">
              <button type="button" className="text-primary font-bold hover:underline" onClick={() => navigate("/join")}>
                רוצים להצטרף? שלחו בקשה למנהל
              </button>
            </p>
            <AdminWhatsAppHelp preset="help" />
          </div>
        )}
      </div>
    </div>
  );
};

export default Auth;
