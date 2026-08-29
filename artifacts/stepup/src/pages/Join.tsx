"use client";

import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { HeartPulse, Loader2 } from "lucide-react";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";
import { APP_PROFESSION_LABELS } from "@/utils/profession-form-config";
import {
  DEFAULT_MONTHLY_PRICE_PER_THERAPIST,
  DEFAULT_TRIAL_DAYS,
  DEFAULT_YEARLY_PRICE_PER_THERAPIST,
  SETTING_KEYS,
  isValidPhone,
} from "@/lib/admin-catalog";
import { AdminWhatsAppHelp } from "@/components/AdminWhatsAppHelp";
import { useSystemSettings } from "@/hooks/use-system-settings";

const Join = () => {
  const navigate = useNavigate();
  const { getNumeric, getValue } = useSystemSettings();
  const trialDays = DEFAULT_TRIAL_DAYS;
  const monthlyPrice = getNumeric(
    SETTING_KEYS.monthlyPricePerTherapist,
    DEFAULT_MONTHLY_PRICE_PER_THERAPIST,
  );
  const yearlyPrice = getNumeric(
    SETTING_KEYS.yearlyPricePerTherapist,
    DEFAULT_YEARLY_PRICE_PER_THERAPIST,
  );
  const paymentInstructions =
    getValue(SETTING_KEYS.paymentInstructions) ||
    "התשלום מתבצע באמצעות BIT או העברה בנקאית. לקבלת פרטים, פנו למנהל המערכת.";
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [profession, setProfession] = useState("");
  const [notes, setNotes] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profession) {
      showError("יש לבחור מקצוע");
      return;
    }
    if (!isValidPhone(phone)) {
      showError("יש למלא מספר טלפון תקין, למשל 050-1234567");
      return;
    }
    if (password.length < 8) {
      showError("הסיסמה חייבת להכיל לפחות 8 תווים");
      return;
    }
    if (password !== passwordConfirmation) {
      showError("הסיסמאות אינן תואמות");
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await invokeApi(
        "join-request",
        {
          full_name: fullName,
          email,
          phone,
          profession,
          notes,
          password,
        },
        { allowAnon: true },
      );
      if (error || data?.error) {
        showError(data?.error || error?.message || "שגיאה בשליחת הבקשה");
        return;
      }
      setSent(true);
       showSuccess("החשבון נוצר בהצלחה. כעת אפשר להיכנס למערכת.");
    } catch (err: any) {
      showError(err.message || "שגיאה בלתי צפויה");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8 font-sans" dir="rtl">
      <div className="max-w-xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <button className="flex items-center gap-2 text-primary font-bold" onClick={() => navigate("/")}>
            <div className="bg-primary p-1.5 rounded-lg">
              <HeartPulse className="w-4 h-4 text-white" />
            </div>
            StepUp
          </button>
          <Button variant="outline" onClick={() => navigate("/auth")}>
            כניסה למערכת
          </Button>
        </div>

        <div>
           <h1 className="text-2xl md:text-3xl font-bold text-slate-900">יצירת חשבון</h1>
            <p className="text-slate-500 text-sm mt-2">
              פתחו חשבון עם שם, אימייל, טלפון, מקצוע וסיסמה אישית. החשבון מופעל אוטומטית עם {trialDays} ימי ניסיון.
            </p>
        </div>

         <Card className="border-none shadow-sm border border-emerald-100 bg-emerald-50/50">
          <CardContent className="p-5 space-y-3">
             <p className="font-bold text-slate-900">ניסיון של {trialDays} יום ללא חיוב</p>
            <p className="text-sm text-slate-600">
                אין צורך להזין כרטיס או אמצעי תשלום, ולא מתבצע חיוב אוטומטי.
                לאחר ההרשמה תקבלו גישה אוטומטית לתקופת ניסיון של {trialDays} ימים,
                עם אפשרות לנהל מטופל פעיל אחד.
              </p>
              <p className="text-sm text-slate-600">
                גישה בתשלום מתחילה רק לאחר קבלת התשלום ואישור ועדכון על ידי מנהל המערכת.
                {paymentInstructions ? ` ${paymentInstructions}` : ""}
            </p>
            <AdminWhatsAppHelp
              preset="payment"
              label="קבלת פרטי תשלום בוואטסאפ"
            />
          </CardContent>
        </Card>

        {sent ? (
          <Card className="border-none">
            <CardContent className="p-6 space-y-3">
              <h2 className="text-lg font-bold">הבקשה התקבלה</h2>
               <p className="text-sm text-slate-600">
                  החשבון נוצר ואושר באופן אוטומטי ללא חיוב. אפשר להיכנס עכשיו עם האימייל והסיסמה שבחרתם.
                  תקופת הניסיון נמשכת {trialDays} ימים וכוללת מטופל פעיל אחד.
              </p>
               <div className="grid grid-cols-2 gap-3">
                 <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                   <p className="text-xs text-slate-500">מסלול חודשי</p>
                   <p className="text-lg font-black">₪{monthlyPrice}</p>
                   <p className="text-xs text-slate-500">לכל מטפל/ת</p>
                 </div>
                 <div className="rounded-xl bg-blue-50 border border-blue-100 p-3">
                   <p className="text-xs text-slate-500">מסלול שנתי</p>
                   <p className="text-lg font-black">₪{yearlyPrice}</p>
                   <p className="text-xs text-slate-500">לכל מטפל/ת</p>
                 </div>
               </div>
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                לא מצאתם את המייל? בדקו גם בתיקיות ספאם, דואר זבל או קידומי מכירות.
              </p>
              <AdminWhatsAppHelp
                preset="payment"
                label="קבלת פרטי תשלום בוואטסאפ"
              />
              <Button onClick={() => navigate("/auth")}>חזרה לכניסה</Button>
            </CardContent>
          </Card>
        ) : (
          <Card className="border-none shadow-sm">
            <CardContent className="p-6">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label>שם מלא</Label>
                  <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
                </div>
                <div className="space-y-2">
                  <Label>אימייל לכניסה</Label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    dir="ltr"
                    className="text-left"
                  />
                </div>
                <div className="space-y-2">
                  <Label>מספר טלפון</Label>
                  <Input
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                    dir="ltr"
                    className="text-left"
                    placeholder="050-1234567"
                    autoComplete="tel"
                  />
                </div>
                <div className="space-y-2">
                  <Label>מקצוע</Label>
                  <Select value={profession} onValueChange={setProfession}>
                    <SelectTrigger>
                      <SelectValue placeholder="בחר מקצוע" />
                    </SelectTrigger>
                    <SelectContent>
                      {APP_PROFESSION_LABELS.map((label) => (
                        <SelectItem key={label} value={label}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>סיסמה אישית</Label>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                    dir="ltr"
                    className="text-left"
                    autoComplete="new-password"
                    placeholder="לפחות 8 תווים"
                  />
                </div>
                <div className="space-y-2">
                  <Label>אימות סיסמה</Label>
                  <Input
                    type="password"
                    value={passwordConfirmation}
                    onChange={(e) => setPasswordConfirmation(e.target.value)}
                    required
                    minLength={8}
                    dir="ltr"
                    className="text-left"
                    autoComplete="new-password"
                  />
                </div>
                <div className="space-y-2">
                  <Label>הודעה למנהל (אופציונלי)</Label>
                  <Textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                    placeholder="למשל: שילמתי ב-BIT בתאריך..."
                  />
                </div>
                <Button type="submit" className="w-full h-11" disabled={loading}>
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "יצירת חשבון והתחלת ניסיון"}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
};

export default Join;
