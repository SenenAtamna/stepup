"use client";

import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { HeartPulse, Lock, CreditCard, Sparkles, Loader2 } from 'lucide-react';
import { showSuccess, showError } from '@/utils/toast';
import { supabase } from '@/lib/supabase';

const Auth = () => {
  const [isLoading, setIsLoading] = useState(true);
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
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

  // Loading spinner while checking existing session
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 font-sans" dir="rtl">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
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
          <div className="bg-primary/5 p-4 md:p-6 border-b border-slate-100">
            <h2 className="text-lg md:text-xl font-bold text-center text-slate-800">כניסה למערכת</h2>
          </div>
          
          <CardContent className="space-y-4 md:space-y-6 pt-4 md:pt-6 p-4 md:p-6">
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
                <Label htmlFor="login-password" className="text-sm md:text-base">סיסמה</Label>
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
          </CardContent>
        </Card>
        
        <p className="text-center text-slate-400 text-xs md:text-sm px-4">
          אין לך חשבון? צור קשר עם מנהל המערכת
        </p>
      </div>
    </div>
  );
};

export default Auth;
