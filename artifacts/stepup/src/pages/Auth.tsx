"use client";

import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

import { HeartPulse, Lock, CreditCard, Sparkles, Loader2, User, KeyRound, Mail, WifiOff } from 'lucide-react';
import { showSuccess, showError } from '@/utils/toast';
import { supabase } from '@/lib/supabase';
import { invokeApi } from '@/lib/apiClient';
import { isConnectionError, DB_WAKING_UP_MSG } from '@/utils/db-error';
import { isSubscriptionBlocked, SUBSCRIPTION_INACTIVE_MESSAGE } from '@/lib/subscription';

const Auth = () => {
  const [isLoading, setIsLoading] = useState(true);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [serviceDown, setServiceDown] = useState(false);
  
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");

  const [fullName, setFullName] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupEmail, setSignupEmail] = useState("");

  const navigate = useNavigate();

  const formatToEmail = (idVal: string) => `${idVal.trim()}@stepupapp.co`;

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
    const checkSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          await checkAdminAndRedirect(session.user);
          return;
        }
      } catch (e) {
        console.error("[Auth] Session check error:", e);
        if (isConnectionError(e)) {
          setServiceDown(true);
        }
      }
      setIsLoading(false);
    };
    checkSession();

    // Run a health check once on mount so the banner appears immediately when
    // the DB is paused before the user even attempts to log in.
    checkServiceHealth();
  }, []);

  const getGoogleRedirectUrl = async () => {
    try {
      const { data } = await supabase
        .from("system_settings")
        .select("value")
        .eq("key", "google_auth_redirect_url")
        .maybeSingle();

      const configuredUrl = data?.value?.trim();
      if (configuredUrl) {
        return configuredUrl;
      }
    } catch (e) {
      console.error("[Auth] Could not load google redirect url from settings:", e);
    }

    return `${window.location.origin}/auth`;
  };

  const checkAdminAndRedirect = async (user: any, options?: { welcome?: boolean }) => {
    try {
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("is_admin, full_name, subscription_status, payment_exempt")
        .eq("id", user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      // FAIL CLOSED: a missing profile row means the entitlement cannot be
      // verified — do not admit the user to the dashboard.
      if (!profile) {
        console.error("[Auth] No profile row for user — denying (fail closed)");
        await supabase.auth.signOut();
        showError("לא ניתן לאמת את סטטוס החשבון. אנא פנה למנהל המערכת.");
        setIsLoading(false);
        return;
      }

      // Authorization derives ONLY from the server-controlled profiles.is_admin
      // (user_metadata is client-editable and must never grant exemptions).
      const isAdmin = profile?.is_admin === true;

      if (!isAdmin && profile && isSubscriptionBlocked(profile.subscription_status, profile.payment_exempt)) {
        await supabase.auth.signOut();
        showError(SUBSCRIPTION_INACTIVE_MESSAGE);
        setIsLoading(false);
        return;
      }

      if (options?.welcome) {
        showSuccess("ברוך הבא!");
      }
      if (isAdmin) {
        navigate('/admin', { replace: true });
      } else {
        navigate('/dashboard', { replace: true });
      }
    } catch (e) {
      // FAIL CLOSED: if the subscription/profile check cannot be completed we
      // do NOT let the user through to the dashboard — they stay on /auth.
      console.error("[Auth] Profile/subscription check error:", e);
      showError(
        isConnectionError(e)
          ? DB_WAKING_UP_MSG
          : "לא ניתן לאמת את סטטוס החשבון כרגע. אנא נסה שוב.",
      );
      setIsLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setGoogleLoading(true);
    try {
      const redirectTo = await getGoogleRedirectUrl();

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
        },
      });

      if (error) {
        throw error;
      }
    } catch (err: any) {
      console.error("[Auth] Google auth error:", err);
      showError(err.message || "שגיאה בהתחברות עם Google");
      setGoogleLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    const email = id.includes('@') ? id.trim().toLowerCase() : formatToEmail(id);
    const cleanPassword = password.trim();

    try {
      const { data: signInData, error } = await supabase.auth.signInWithPassword({
        email,
        password: cleanPassword,
      });

      if (error) {
        if (isConnectionError(error)) {
          setServiceDown(true);
          showError(DB_WAKING_UP_MSG);
        } else if (error.message === "Invalid login credentials") {
          showError("פרטי הכניסה שגויים. אנא בדוק את מספר הזהות והסיסמה.");
        } else {
          showError(error.message);
        }
        setIsLoading(false);
        return;
      }

      const user = signInData?.user;
      if (user) {
        await checkAdminAndRedirect(user, { welcome: true });
      } else {
        showSuccess("ברוך הבא!");
        navigate('/dashboard', { replace: true });
      }
    } catch (err: any) {
      console.error("[Auth] Login unexpected error:", err);
      if (isConnectionError(err)) {
        setServiceDown(true);
        showError(DB_WAKING_UP_MSG);
      } else {
        showError(err.message || "שגיאה בהתחברות");
      }
      setIsLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      showError("אנא הזן שם מלא");
      return;
    }
    if (!signupEmail.trim() || !signupEmail.includes('@')) {
      showError("אנא הזן כתובת אימייל תקינה");
      return;
    }
    if (signupPassword.trim().length < 6) {
      showError("הסיסמה חייבת להכיל לפחות 6 תווים");
      return;
    }

    setIsLoading(true);

    const body = {
      password: signupPassword.trim(),
      full_name: fullName.trim(),
      is_admin: false,
      email: signupEmail.trim(),
    };

    try {
      const { data, error } = await invokeApi('create-user', body, { allowAnon: true });

      if (error) throw error;

      if (data?.error) {
        showError(data.error);
        setIsLoading(false);
        return;
      }

      showSuccess("ההרשמה הושלמה בהצלחה! כעת ניתן להתחבר.");
      setMode('login');
      setId(signupEmail.trim());
      setPassword("");
    } catch (err: any) {
      console.error("[Auth] Signup error:", err);
      const msg = err.message || "";
      if (msg === DB_WAKING_UP_MSG || isConnectionError(err)) {
        setServiceDown(true);
        showError(DB_WAKING_UP_MSG);
      } else if (msg.toLowerCase().includes("already registered") || msg.toLowerCase().includes("already exists")) {
        showError("כתובת האימייל כבר רשומה במערכת. נסה להתחבר.");
      } else {
        showError(msg || "שגיאה בתהליך ההרשמה");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id.trim()) {
      showError("אנא הזן אימייל או מספר זהות תחילה");
      return;
    }
    setIsLoading(true);

    const email = id.includes('@') ? id.trim().toLowerCase() : formatToEmail(id);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth?type=recovery`,
      });

      if (error) {
        if (isConnectionError(error)) {
          setServiceDown(true);
          showError(DB_WAKING_UP_MSG);
        } else {
          showError(error.message);
        }
      } else {
        showSuccess("קישור לאיפוס סיסמה נשלח למנהל המערכת / לתיבת הדואר שלך");
        setShowForgotPassword(false);
      }
    } catch (err: any) {
      if (isConnectionError(err)) {
        setServiceDown(true);
        showError(DB_WAKING_UP_MSG);
      } else {
        showError(err.message || "שגיאה בשליחת קישור איפוס");
      }
    }
    setIsLoading(false);
  };

  if (isLoading && !id && !password && !signupEmail && !signupPassword) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-3 md:p-4 font-sans" dir="rtl">
        <div className="w-full max-w-md space-y-6 md:space-y-8 animate-pulse">
          <div className="text-center space-y-3">
            <div className="flex justify-center">
              <div className="bg-slate-200 w-16 h-16 rounded-2xl" />
            </div>
            <div className="bg-slate-200 h-8 w-24 mx-auto rounded-lg" />
            <div className="bg-slate-200 h-4 w-48 mx-auto rounded-lg" />
          </div>
          <Card className="border-none shadow-xl overflow-hidden">
            <div className="bg-slate-100 h-16 w-full" />
            <CardContent className="space-y-4 md:space-y-6 pt-4 p-4 md:p-6">
              <div className="space-y-2">
                <div className="bg-slate-200 h-4 w-20 rounded" />
                <div className="bg-slate-200 h-11 w-full rounded-xl" />
              </div>
              <div className="space-y-2">
                <div className="bg-slate-200 h-4 w-16 rounded" />
                <div className="bg-slate-200 h-11 w-full rounded-xl" />
              </div>
              <div className="bg-slate-200 h-12 w-full rounded-xl" />
              <div className="bg-slate-100 h-6 w-full rounded" />
              <div className="bg-slate-200 h-12 w-full rounded-xl" />
            </CardContent>
          </Card>
        </div>
      </div>
    );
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
            <div className="bg-primary p-2.5 md:p-3 rounded-2xl shadow-lg">
              <HeartPulse className="w-7 h-7 md:w-8 md:h-8 text-white" />
            </div>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900">StepUp</h1>
          <p className="text-sm md:text-base text-slate-500">ניהול טיפולים ומעקב חינוכי פשוט וחכם</p>
        </div>

        <Card className="border-none shadow-xl overflow-hidden">
          <div className="bg-primary/5 border-b border-slate-100 flex p-1">
            <button
              onClick={() => { setMode('login'); setShowForgotPassword(false); }}
              className={`flex-1 py-3 text-sm font-bold rounded-xl transition-all ${mode === 'login' && !showForgotPassword ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
            >
              כניסה
            </button>
            {/* Public self-signup is disabled — accounts are created by the
                admin only (Admin panel → AddUserDialog). To re-enable, restore
                the הרשמה tab button here and lift the admin-only restriction in
                api-server/src/routes/create-user.ts. */}
          </div>
          
          <CardContent className="space-y-4 md:space-y-6 pt-4 md:pt-6 p-4 md:p-6">
            {!showForgotPassword && (
              <Button
                type="button"
                variant="outline"
                className="w-full h-11 md:h-12 border-slate-200 bg-white hover:bg-slate-50 text-slate-800 gap-2 text-base md:text-lg rounded-xl"
                onClick={handleGoogleAuth}
                disabled={googleLoading || isLoading}
              >
                {googleLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 md:w-5 md:h-5" />}
                המשך עם Google
              </Button>
            )}

            {!showForgotPassword && (
              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-slate-200"></span>
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-white px-2 text-slate-500">או</span>
                </div>
              </div>
            )}

            {showForgotPassword ? (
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
                      onChange={(e) => setId(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="flex gap-2 pt-2">
                  <Button type="submit" className="flex-1 h-11" disabled={isLoading}>
                    {isLoading ? "שולח..." : "שלח קישור"}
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
            ) : mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-3 md:space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="login-id" className="text-sm md:text-base">מספר זהות או אימייל</Label>
                  <div className="relative">
                    <CreditCard className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="login-id"
                      placeholder="הזן מספר זהות או אימייל"
                      className="pr-10 h-11 text-sm md:text-base"
                      value={id}
                      onChange={(e) => setId(e.target.value)}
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
                    <Lock className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="login-password"
                      type="password"
                      placeholder="******"
                      className="pr-10 h-11 text-sm md:text-base"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full h-11 md:h-12 text-base md:text-lg" disabled={isLoading}>
                  {isLoading ? "מתחבר..." : "כניסה"}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleSignup} className="space-y-3 md:space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="signup-name">שם מלא</Label>
                  <div className="relative">
                    <User className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="signup-name"
                      placeholder="הזן שם מלא"
                      className="pr-10 h-11"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="signup-email">כתובת אימייל</Label>
                  <div className="relative">
                    <Mail className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="signup-email"
                      type="email"
                      placeholder="email@example.com"
                      className="pr-10 h-11"
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="signup-password">סיסמה חדשה</Label>
                  <div className="relative">
                    <KeyRound className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="signup-password"
                      type="password"
                      placeholder="לפחות 6 תווים"
                      className="pr-10 h-11"
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <Button type="submit" className="w-full h-11 md:h-12 text-base md:text-lg rounded-xl" disabled={isLoading}>
                  {isLoading ? "יוצר חשבון..." : "הירשם כעת"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
        
        <p className="text-center text-slate-400 text-xs md:text-sm px-4">
          פלטפורמת StepUp פועלת בהתאם לתקנות אבטחת המידע הרפואי בישראל
        </p>
      </div>
    </div>
  );
};

export default Auth;