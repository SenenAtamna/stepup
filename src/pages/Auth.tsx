"use client";

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HeartPulse, Lock, Phone, User, Sparkles } from 'lucide-react';
import { showSuccess, showError } from '@/utils/toast';
import { supabase } from '@/lib/supabase';

const Auth = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const navigate = useNavigate();

  const formatPhone = (p: string) => {
    // מנקה הכל חוץ מספרות
    const cleaned = p.replace(/\D/g, '');
    
    // אם המספר מתחיל ב-0, מחליפים ב-+972
    if (cleaned.startsWith('0')) {
      return '+972' + cleaned.substring(1);
    }
    
    // אם המספר כבר מתחיל ב-972 אבל בלי פלוס
    if (cleaned.startsWith('972')) {
      return '+' + cleaned;
    }
    
    // אם זה מספר קצר מדי או לא מזוהה, מחזירים כפי שהוא (Supabase יזרוק שגיאה אם זה לא תקין)
    return cleaned.startsWith('+') ? cleaned : '+' + cleaned;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phone.length < 9) {
      showError("מספר טלפון לא תקין");
      return;
    }
    
    setIsLoading(true);
    const formattedPhone = formatPhone(phone);

    const { error } = await supabase.auth.signInWithPassword({
      phone: formattedPhone,
      password,
    });

    if (error) {
      showError("שגיאה בכניסה. וודא שהמספר והסיסמה נכונים.");
    } else {
      showSuccess("ברוך הבא!");
      navigate('/dashboard');
    }
    setIsLoading(false);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phone.length < 9) {
      showError("מספר טלפון לא תקין");
      return;
    }

    setIsLoading(true);
    const formattedPhone = formatPhone(phone);
    
    const { error } = await supabase.auth.signUp({
      phone: formattedPhone,
      password,
      options: {
        data: {
          full_name: fullName,
          role: 'occupational_therapist',
          trial_start: new Date().toISOString(),
        },
      },
    });

    if (error) {
      // אם ה-SMS לא מוגדר ב-Supabase, זו השגיאה הנפוצה
      if (error.message.includes("SMS")) {
        showError("שגיאת שרת: אימות SMS לא מוגדר. פנה למנהל המערכת.");
      } else {
        showError(error.message);
      }
    } else {
      showSuccess("נרשמת בהצלחה!");
      navigate('/dashboard');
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
                    <Label htmlFor="phone">מספר טלפון</Label>
                    <div className="relative">
                      <Phone className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input 
                        id="phone" 
                        type="tel" 
                        placeholder="053-3379081" 
                        className="pr-10" 
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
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
                    <Label htmlFor="reg-phone">מספר טלפון</Label>
                    <div className="relative">
                      <Phone className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                      <Input 
                        id="reg-phone" 
                        type="tel" 
                        placeholder="053-3379081" 
                        className="pr-10" 
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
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