"use client";

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HeartPulse, Lock, User, Sparkles, CreditCard, AlertCircle } from 'lucide-react';
import { showSuccess, showError } from '@/utils/toast';
import { supabase } from '@/lib/supabase';

const Auth = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [idNumber, setIdNumber] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [showRateLimitHelp, setShowRateLimitHelp] = useState(false);
  const navigate = useNavigate();

  // מיפוי פנימי של מספר זהות לאימייל לצורכי Supabase Auth
  const formatToEmail = (id: string) => {
    return `${id.trim()}@stepup.internal`;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    
    const email = formatToEmail(idNumber);
    const { error } = await supabase.auth.signInWithPassword({
      email: email,
      password: password.trim(),
    });

    if (error) {
      console.error("Login error:", error);
      showError("שגיאה בכניסה: וודא שמספר הזהות והסיסמה נכונים");
    } else {
      showSuccess("ברוך הבא!");
      navigate('/dashboard');
    }
    setIsLoading(false);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setShowRateLimitHelp(false);

    const cleanId = idNumber.trim();
    const cleanName = fullName.trim();
    const cleanPassword = password.trim();

    if (cleanId.length < 5) {
      showError("מספר זהות קצר מדי");
      setIsLoading(false);
      return;
    }

    const email = formatToEmail(cleanId);
    
    const { error: signUpError } = await supabase.auth.signUp({
      email: email,
      password: cleanPassword,
      options: {
        data: {
          full_name: cleanName,
          id_number: cleanId,
          role: 'occupational_therapist',
          trial_start: new Date().toISOString(),
        },
      },
    });

    if (signUpError) {
      console.error("Signup error:", signUpError);
      if (signUpError.status === 429) {
        setShowRateLimitHelp(true);
        showError("שגיאת Rate Limit. וודא שביטלת את 'Confirm Email' ב-Supabase.");
      } else {
        showError(signUpError.message);
      }
    } else {
      showSuccess("החשבון נוצר בהצלחה! כעת ניתן להיכנס.");
    }
    setIsLoading(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 font-sans" dir="rtl">
      <div className="w-full max-w-md space-y-8">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <div className="bg-primary p-3 rounded-2xl shadow-lg">
              <HeartPulse className="w-8 h-8 text-white" />
            </div>
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">StepUp</h1>
          <p className="text-slate-500">ניהול טיפולים חכם ומקצועי</p>
        </div>

        {showRateLimitHelp && (
          <div className="bg-amber-50 border border-amber-200 p-4 rounded-2xl space-y-2 text-sm text-amber-800">
            <div className="flex items-center gap-2 font-bold">
              <AlertCircle className="w-4 h-4" />
              הנחיות לפתרון:
            </div>
            <p>כדי לאפשר הרשמה ללא אימייל אמיתי, עליך לכבות את <b>Confirm email</b> בהגדרות ה-Authentication ב-Supabase Dashboard.</p>
          </div>
        )}

        <Card className="border-none shadow-xl">
          <Tabs defaultValue="login" className="w-full">
            <CardHeader className="pb-0">
              <TabsList className="grid w-full grid-cols-2 mb-4">
                <TabsTrigger value="login">התחברות</TabsTrigger>
                <TabsTrigger value="register">הרשמה</TabsTrigger>
              </TabsList>
            </CardHeader>
            
            <CardContent>
              <TabsContent value="login">
                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="login-id">מספר תעודת זהות / רישיון</Label>
                    <div className="relative">
                      <CreditCard className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input 
                        id="login-id" 
                        placeholder="הזן מספר זהות" 
                        className="pr-10" 
                        value={idNumber}
                        onChange={(e) => setIdNumber(e.target.value)}
                        required 
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="login-password">סיסמה</Label>
                    <div className="relative">
                      <Lock className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input 
                        id="login-password" 
                        type="password" 
                        className="pr-10" 
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required 
                      />
                    </div>
                  </div>
                  <Button type="submit" className="w-full h-11 text-lg" disabled={isLoading}>
                    {isLoading ? "מתחבר..." : "כניסה למערכת"}
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="register">
                <form onSubmit={handleRegister} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="reg-name">שם מלא</Label>
                    <div className="relative">
                      <User className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input 
                        id="reg-name" 
                        placeholder="ישראל ישראלי" 
                        className="pr-10" 
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required 
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="reg-id">מספר תעודת זהות / רישיון</Label>
                    <div className="relative">
                      <CreditCard className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input 
                        id="reg-id" 
                        placeholder="000000000" 
                        className="pr-10" 
                        value={idNumber}
                        onChange={(e) => setIdNumber(e.target.value)}
                        required 
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="reg-password">סיסמה</Label>
                    <div className="relative">
                      <Lock className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input 
                        id="reg-password" 
                        type="password" 
                        className="pr-10" 
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required 
                      />
                    </div>
                  </div>
                  <div className="bg-primary/5 p-4 rounded-xl border border-primary/10">
                    <p className="text-xs text-slate-600">מסלול ניסיון: 14 יום חינם, עד 2 מטופלים.</p>
                  </div>
                  <Button type="submit" className="w-full h-11 text-lg shadow-lg shadow-primary/20" disabled={isLoading}>
                    {isLoading ? "יוצר חשבון..." : "התחל עכשיו"}
                  </Button>
                </form>
              </TabsContent>
            </CardContent>
          </Tabs>
        </Card>
      </div>
    </div>
  );
};

export default Auth;