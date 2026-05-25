"use client";

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HeartPulse, Lock, User, CreditCard, AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';
import { showSuccess, showError } from '@/utils/toast';
import { supabase } from '@/lib/supabase';

const Auth = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [isRegistered, setIsRegistered] = useState(false);
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [showConfigHelp, setShowConfigHelp] = useState(false);
  const [activeTab, setActiveTab] = useState("login");
  const navigate = useNavigate();

  const formatToEmail = (idVal: string) => `${idVal.trim()}@stepup.com`;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setShowConfigHelp(false);
    
    const { error } = await supabase.auth.signInWithPassword({
      email: formatToEmail(id),
      password: password.trim(),
    });

    if (error) {
      console.error("Login error:", error);
      if (error.message.includes("Email not confirmed")) {
        setShowConfigHelp(true);
        showError("החשבון טרם אושר. יש לכבות את 'Confirm Email' בהגדרות Supabase.");
      } else {
        showError(error.message === "Invalid login credentials" ? "מספר זהות או סיסמה שגויים" : error.message);
      }
    } else {
      showSuccess("ברוך הבא!");
      navigate('/dashboard');
    }
    setIsLoading(false);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (password.length < 6) {
      showError("הסיסמה חייבת להכיל לפחות 6 תווים");
      return;
    }

    setIsLoading(true);
    setShowConfigHelp(false);

    const { data, error } = await supabase.auth.signUp({
      email: formatToEmail(id),
      password: password.trim(),
      options: {
        data: {
          full_name: name.trim(),
          id_number: id.trim(),
          trial_start: new Date().toISOString(),
        },
      },
    });

    if (error) {
      console.error("Signup error details:", error);
      if (error.status === 429 || error.message.includes("Email not confirmed")) {
        setShowConfigHelp(true);
      }
      showError(error.message);
    } else if (data.user) {
      if (data.session) {
        showSuccess("ברוך הבא!");
        navigate('/dashboard');
      } else {
        setIsRegistered(true);
        showSuccess("החשבון נוצר בהצלחה!");
      }
    }
    setIsLoading(false);
  };

  const handleDemoLogin = async () => {
    setIsLoading(true);
    const demoId = "123456789";
    const demoPass = "demo123456";
    const demoEmail = formatToEmail(demoId);

    // Try to sign in
    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
      email: demoEmail,
      password: demoPass,
    });

    if (signInError) {
      // If sign in fails, try to register the demo user
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: demoEmail,
        password: demoPass,
        options: {
          data: {
            full_name: "משתמש דמו",
            id_number: demoId,
            trial_start: new Date().toISOString(),
          },
        },
      });
      
      if (signUpError) {
        showError("שגיאה בכניסת דמו: " + signUpError.message);
      } else {
        showSuccess("נוצר חשבון דמו חדש!");
        if (signUpData.session) navigate('/dashboard');
        else {
          setIsRegistered(true);
          setShowConfigHelp(true);
        }
      }
    } else {
      showSuccess("נכנסת כמשתמש דמו");
      navigate('/dashboard');
    }
    setIsLoading(false);
  };

  if (isRegistered) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 font-sans" dir="rtl">
        <Card className="w-full max-w-md border-none shadow-xl p-8 text-center space-y-6">
          <div className="flex justify-center">
            <div className="bg-green-100 p-4 rounded-full">
              <CheckCircle2 className="w-12 h-12 text-green-600" />
            </div>
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-slate-900">תודה על ההרשמה!</h2>
            <p className="text-slate-500">החשבון שלך נוצר בהצלחה במערכת StepUp.</p>
            {showConfigHelp && (
              <p className="text-amber-600 text-sm font-bold mt-4 bg-amber-50 p-3 rounded-lg border border-amber-100">
                שים לב: עליך לכבות את "Confirm Email" ב-Supabase כדי שתוכל להיכנס.
              </p>
            )}
          </div>
          <Button 
            className="w-full h-12 text-lg" 
            onClick={() => {
              setIsRegistered(false);
              setActiveTab("login");
            }}
          >
            עבור למסך כניסה
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 font-sans" dir="rtl">
      <div className="w-full max-w-md space-y-8">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <div className="bg-primary p-3 rounded-2xl shadow-lg">
              <HeartPulse className="w-8 h-8 text-white" />
            </div>
          </div>
          <h1 className="text-3xl font-bold text-slate-900">StepUp</h1>
          <p className="text-slate-500">ניהול טיפולים פשוט וחכם</p>
        </div>

        {showConfigHelp && (
          <div className="bg-amber-50 border border-amber-200 p-4 rounded-2xl text-sm text-amber-800 animate-in fade-in slide-in-from-top-2">
            <div className="flex items-center gap-2 font-bold mb-1">
              <AlertCircle className="w-4 h-4" />
              פעולה נדרשת ב-Supabase:
            </div>
            <p>יש לכבות את <b>Confirm email</b> תחת Authentication {"->"} Providers {"->"} Email כדי לאפשר כניסה ללא אישור אימייל.</p>
          </div>
        )}

        <Card className="border-none shadow-xl">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <CardHeader className="pb-0">
              <TabsList className="grid w-full grid-cols-2 mb-4">
                <TabsTrigger value="login">כניסה</TabsTrigger>
                <TabsTrigger value="register">הרשמה</TabsTrigger>
              </TabsList>
            </CardHeader>
            
            <CardContent className="space-y-4">
              <TabsContent value="login">
                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="login-id">מספר זהות</Label>
                    <div className="relative">
                      <CreditCard className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input 
                        id="login-id" 
                        placeholder="הזן מספר זהות" 
                        className="pr-10" 
                        value={id}
                        onChange={(e) => setId(e.target.value)}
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
                        placeholder="******"
                        className="pr-10" 
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required 
                      />
                    </div>
                  </div>
                  <Button type="submit" className="w-full h-11" disabled={isLoading}>
                    {isLoading ? "מתחבר..." : "כניסה"}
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
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required 
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="reg-id">מספר זהות</Label>
                    <div className="relative">
                      <CreditCard className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input 
                        id="reg-id" 
                        placeholder="000000000" 
                        className="pr-10" 
                        value={id}
                        onChange={(e) => setId(e.target.value)}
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
                        placeholder="לפחות 6 תווים"
                        className="pr-10" 
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required 
                      />
                    </div>
                  </div>
                  <Button type="submit" className="w-full h-11" disabled={isLoading}>
                    {isLoading ? "יוצר חשבון..." : "הרשמה וניסיון חינם"}
                  </Button>
                </form>
              </TabsContent>

              <div className="relative py-4">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-slate-200"></span>
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-white px-2 text-slate-500">או</span>
                </div>
              </div>

              <Button 
                variant="outline" 
                className="w-full h-11 border-primary/20 text-primary hover:bg-primary/5 gap-2" 
                onClick={handleDemoLogin}
                disabled={isLoading}
              >
                <Sparkles className="w-4 h-4" />
                כניסת דמו מהירה
              </Button>
            </CardContent>
          </Tabs>
        </Card>
      </div>
    </div>
  );
};

export default Auth;