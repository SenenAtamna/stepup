"use client";

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HeartPulse, Lock, User, Sparkles, Mail, AlertCircle, CreditCard } from 'lucide-react';
import { showSuccess, showError } from '@/utils/toast';
import { supabase } from '@/lib/supabase';

const Auth = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const navigate = useNavigate();

  const formatToEmail = (id: string) => {
    const cleaned = id.trim().toLowerCase();
    if (cleaned.includes('@')) return cleaned;
    return `${cleaned}@stepup.app`;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    const email = formatToEmail(identifier);

    const { error } = await supabase.auth.signInWithPassword({
      email: email,
      password,
    });

    if (error) {
      console.error("Login error:", error);
      showError("שגיאה בכניסה: וודא שהמזהה והסיסמה נכונים");
    } else {
      showSuccess("ברוך הבא!");
      navigate('/dashboard');
    }
    setIsLoading(false);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    // 1. בדיקה אם מספר הזהות כבר קיים במערכת (דרך טבלת הפרופילים הציבורית)
    const { data: existingProfile, error: checkError } = await supabase
      .from('profiles')
      .select('id')
      .eq('id_number', idNumber)
      .maybeSingle();

    if (existingProfile) {
      showError("מספר זהות/רישיון זה כבר רשום במערכת");
      setIsLoading(false);
      return;
    }

    const email = formatToEmail(identifier);
    
    // 2. ביצוע ההרשמה
    const { error: signUpError } = await supabase.auth.signUp({
      email: email,
      password,
      options: {
        data: {
          full_name: fullName,
          id_number: idNumber,
          role: 'occupational_therapist',
          trial_start: new Date().toISOString(),
        },
      },
    });

    if (signUpError) {
      console.error("Signup error:", signUpError);
      if (signUpError.message.includes("already registered")) {
        showError("מזהה משתמש זה כבר קיים במערכת");
      } else {
        showError(signUpError.message);
      }
    } else {
      showSuccess("נרשמת בהצלחה! כעת ניתן להיכנס למערכת.");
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
          <p className="text-slate-500">הבית המקצועי לריפוי בעיסוק</p>
        </div>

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
                    <Label htmlFor="identifier">מזהה משתמש / אימייל</Label>
                    <div className="relative">
                      <User className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input 
                        id="identifier" 
                        placeholder="הזן מזהה או אימייל" 
                        className="pr-10" 
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        required 
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="password">סיסמה</Label>
                    <div className="relative">
                      <Lock className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input 
                        id="password" 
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
                    <Label htmlFor="name">שם מלא</Label>
                    <div className="relative">
                      <User className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input 
                        id="name" 
                        placeholder="ישראל ישראלי" 
                        className="pr-10" 
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required 
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="id-number">מספר תעודת זהות / רישיון</Label>
                    <div className="relative">
                      <CreditCard className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input 
                        id="id-number" 
                        placeholder="000000000" 
                        className="pr-10" 
                        value={idNumber}
                        onChange={(e) => setIdNumber(e.target.value)}
                        required 
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="reg-identifier">מזהה משתמש / אימייל</Label>
                    <div className="relative">
                      <Mail className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input 
                        id="reg-identifier" 
                        placeholder="הזן מזהה או אימייל" 
                        className="pr-10" 
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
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
                  <div className="bg-primary/5 p-4 rounded-xl border border-primary/10 space-y-2">
                    <div className="flex items-center gap-2 text-primary font-bold text-sm">
                      <Sparkles className="w-4 h-4" />
                      מסלול ניסיון חינם
                    </div>
                    <p className="text-xs text-slate-600">14 יום, עד 2 מטופלים. לאחר מכן 70 ש״ח לחודש.</p>
                  </div>
                  <Button type="submit" className="w-full h-11 text-lg shadow-lg shadow-primary/20" disabled={isLoading}>
                    {isLoading ? "יוצר חשבון..." : "התחל 14 ימי ניסיון חינם"}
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