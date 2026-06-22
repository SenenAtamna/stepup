"use client";

import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HeartPulse, Lock, CreditCard, Sparkles, Loader2, User, KeyRound, Building, Briefcase } from 'lucide-react';
import { showSuccess, showError } from '@/utils/toast';
import { supabase } from '@/lib/supabase';

const Auth = () => {
  const [isLoading, setIsLoading] = useState(true);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  
  // Login fields
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");

  // Signup fields
  const [fullName, setFullName] = useState("");
  const [signupId, setSignupId] = useState("");
  const [profession, setProfession] = useState("ריפוי בעיסוק");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [institution, setInstitution] = useState("");
  const [signupPassword, setSignupPassword] = useState("");

  const navigate = useNavigate();

  const formatToEmail = (idVal: string) => `${idVal.trim()}@stepupapp.co`;

  // On mount: check if already logged in and redirect immediately
  useEffect(() => {
    const checkSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          console.log("[Auth] Existing session found:", session.user.id);
          await checkAdminAndRedirect(session.user);
          return;
        }
      } catch (e) {
        console.error("[Auth] Session check error:", e);
      }
      setIsLoading(false);
    };
    checkSession();
  }, []);

  const checkAdminAndRedirect = async (user: any) => {
    try {
      // Primary check: profiles table
      const { data: profile } = await supabase
        .from("profiles")
        .select("is_admin, full_name, subscription_status")
        .eq("id", user.id)
        .maybeSingle();

      // Fallback check: user_metadata (set during signup via edge function)
      const isAdminFromMeta = user.user_metadata?.is_admin === true;
      const isAdmin = profile?.is_admin === true || isAdminFromMeta;

      console.log("[Auth] Admin check:", {
        userId: user.id,
        profileAdmin: profile?.is_admin,
        metaAdmin: isAdminFromMeta,
        final: isAdmin,
      });

      if (isAdmin) {
        navigate('/admin', { replace: true });
      } else {
        navigate('/dashboard', { replace: true });
      }
    } catch (e) {
      console.error("[Auth] Admin check error:", e);
      navigate('/dashboard', { replace: true });
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    const email = formatToEmail(id);
    const cleanPassword = password.trim();
    console.log("[Auth] Attempting login with:", email);

    const { data: signInData, error } = await supabase.auth.signInWithPassword({
      email,
      password: cleanPassword,
    });

    if (error) {
      if (error.message === "Invalid login credentials") {
        showError("פרטי הכניסה שגויים. אנא בדוק את מספר הזהות והסיסמה.");
      } else {
        showError(error.message);
      }
      setIsLoading(false);
      return;
    }

    showSuccess("ברוך הבא!");
    const user = signInData?.user;
    if (user) {
      await checkAdminAndRedirect(user);
    } else {
      navigate('/dashboard', { replace: true });
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signupId.trim().length < 8) {
      showError("מספר זהות אינו תקין");
      return;
    }
    if (signupPassword.trim().length < 6) {
      showError("הסיסמה חייבת להכיל לפחות 6 תווים");
      return;
    }

    setIsLoading(true);

    const body = {
      id_number: signupId.trim(),
      password: signupPassword.trim(),
      full_name: fullName.trim(),
      profession: profession,
      license_number: licenseNumber.trim() || undefined,
      institution: institution.trim() || undefined,
      is_admin: false,
    };

    try {
      const { data, error } = await supabase.functions.invoke('create-user', {
        body
      });

      if (error) throw error;

      if (data?.error) {
        showError(data.error);
        setIsLoading(false);
        return;
      }

      showSuccess("ההרשמה הושלמה בהצלחה! כעת ניתן להתחבר.");
      setMode('login');
      setId(signupId);
      setPassword("");
    } catch (err: any) {
      console.error("[Auth] Signup error:", err);
      showError(err.message || "שגיאה בתהליך ההרשמה");
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id.trim()) {
      showError("אנא הזן מספר זהות תחילה");
      return;
    }
    setIsLoading(true);

    const email = formatToEmail(id);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth?type=recovery`,
    });

    if (error) {
      showError(error.message);
    } else {
      showSuccess("קישור לאיפוס סיסמה נשלח למנהל המערכת / לתיבת הדואר שלך");
      setShowForgotPassword(false);
    }
    setIsLoading(false);
  };

  const handleDemoLogin = async () => {
    setIsLoading(true);
    const demoEmail = formatToEmail("123456789");
    const { data: signInData, error } = await supabase.auth.signInWithPassword({
      email: demoEmail,
      password: "demo123456",
    });

    if (error) {
      showError("שגיאה בכניסת דמו. אנא נסה שוב מאוחר יותר.");
      setIsLoading(false);
      return;
    }

    showSuccess("נכנסת כמשתמש דמו");
    const user = signInData?.user;
    if (user) {
      await checkAdminAndRedirect(user);
    } else {
      navigate('/dashboard', { replace: true });
    }
  };

  // Branded Loading Skeleton on initial mount
  if (isLoading && !id && !signupId && !password && !signupPassword) {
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
            <button
              onClick={() => { setMode('signup'); setShowForgotPassword(false); }}
              className={`flex-1 py-3 text-sm font-bold rounded-xl transition-all ${mode === 'signup' && !showForgotPassword ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
            >
              הרשמה
            </button>
          </div>
          
          <CardContent className="space-y-4 md:space-y-6 pt-4 md:pt-6 p-4 md:p-6">
            {showForgotPassword ? (
              <form onSubmit={handleForgotPassword} className="space-y-3 md:space-y-4">
                <div className="space-y-1 text-center">
                  <h3 className="text-lg font-bold text-slate-800">איפוס סיסמה</h3>
                  <p className="text-xs text-slate-400">איפוס סיסמה מתבצע באמצעות מספר הזהות שלך</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="forgot-id">מספר זהות</Label>
                  <div className="relative">
                    <CreditCard className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="forgot-id"
                      placeholder="הזן מספר זהות"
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
                  <Label htmlFor="login-id" className="text-sm md:text-base">מספר זהות</Label>
                  <div className="relative">
                    <CreditCard className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="login-id"
                      placeholder="הזן מספר זהות"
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
                  <Label htmlFor="signup-id">מספר זהות</Label>
                  <div className="relative">
                    <CreditCard className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="signup-id"
                      placeholder="הזן מספר זהות"
                      className="pr-10 h-11"
                      value={signupId}
                      onChange={(e) => setSignupId(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>מקצוע</Label>
                  <Select value={profession} onValueChange={setProfession}>
                    <SelectTrigger className="h-11 text-right flex-row-reverse">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent dir="rtl">
                      <SelectItem value="ריפוי בעיסוק" className="text-right">ריפוי בעיסוק</SelectItem>
                      <SelectItem value="קלינאית תקשורת" className="text-right">קלינאי תקשורת</SelectItem>
                      <SelectItem value="חינוך (חינוך מיוחד)" className="text-right">חינוך (חינוך מיוחד)</SelectItem>
                      <SelectItem value="מנתח/ת התנהגות" className="text-right">מנתח/ת התנהגות</SelectItem>
                      {/* מוסתר לעתיד:
                      <SelectItem value="אחר" className="text-right">אחר</SelectItem>
                      */}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-2">
                    <Label htmlFor="signup-license">מספר רישיון (אופציונלי)</Label>
                    <div className="relative">
                      <Briefcase className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input
                        id="signup-license"
                        placeholder="מספר רישיון"
                        className="pr-10 h-11 text-xs"
                        value={licenseNumber}
                        onChange={(e) => setLicenseNumber(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="signup-inst">מוסד/קליניקה (אופציונלי)</Label>
                    <div className="relative">
                      <Building className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input
                        id="signup-inst"
                        placeholder="שם מוסד"
                        className="pr-10 h-11 text-xs"
                        value={institution}
                        onChange={(e) => setInstitution(e.target.value)}
                      />
                    </div>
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

            {!showForgotPassword && mode === 'login' && (
              <>
                <div className="relative py-2">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-slate-200"></span>
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-white px-2 text-slate-500">או</span>
                  </div>
                </div>

                <Button
                  variant="outline"
                  className="w-full h-11 md:h-12 border-primary/20 text-primary hover:bg-primary/5 gap-2 text-base md:text-lg"
                  onClick={handleDemoLogin}
                  disabled={isLoading}
                >
                  <Sparkles className="w-4 h-4 md:w-5 md:h-5" />
                  כניסת דמו מהירה
                </Button>
              </>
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
