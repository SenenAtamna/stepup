"use client";

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HeartPulse, Lock, Phone, User, Briefcase } from 'lucide-react';
import { showSuccess, showError } from '@/utils/toast';
import { supabase } from '@/lib/supabase';

const Auth = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("");
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    
    // Supabase phone login requires the phone number in E.164 format
    const formattedPhone = phone.startsWith('+') ? phone : `+972${phone.startsWith('0') ? phone.substring(1) : phone}`;

    const { error } = await supabase.auth.signInWithPassword({
      phone: formattedPhone,
      password,
    });

    if (error) {
      showError("שגיאה בהתחברות: וודא שהפרטים נכונים");
    } else {
      showSuccess("ברוך הבא!");
      navigate('/dashboard');
    }
    setIsLoading(false);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!role) {
      showError("אנא בחר תפקיד מקצועי");
      return;
    }
    
    setIsLoading(true);
    const formattedPhone = phone.startsWith('+') ? phone : `+972${phone.startsWith('0') ? phone.substring(1) : phone}`;
    
    const { error } = await supabase.auth.signUp({
      phone: formattedPhone,
      password,
      options: {
        data: {
          full_name: fullName,
          role: role,
        },
      },
    });

    if (error) {
      showError(error.message);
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
          <p className="text-slate-500">הבית המקצועי לצוות הפרא-רפואי</p>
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
                        placeholder="050-0000000" 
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
                        placeholder="050-0000000" 
                        className="pr-10" 
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        required 
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="role">תפקיד מקצועי</Label>
                    <div className="relative">
                      <Briefcase className="absolute right-3 top-3 h-4 w-4 text-slate-400 z-10" />
                      <Select onValueChange={setRole} required>
                        <SelectTrigger className="pr-10">
                          <SelectValue placeholder="בחר תפקיד..." />
                        </SelectTrigger>
                        <SelectContent dir="rtl">
                          <SelectItem value="occupational_therapist">מרפאה בעיסוק</SelectItem>
                          <SelectItem value="physiotherapist">פיזיותרפיסט/ית</SelectItem>
                          <SelectItem value="speech_therapist">קלינאי/ת תקשורת</SelectItem>
                          <SelectItem value="psychologist">פסיכולוג/ית</SelectItem>
                          <SelectItem value="other">אחר</SelectItem>
                        </SelectContent>
                      </Select>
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
                  <Button type="submit" className="w-full h-11 text-lg" disabled={isLoading}>
                    {isLoading ? "יוצר חשבון..." : "הרשמה למנוי (70 ש״ח/חודש)"}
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