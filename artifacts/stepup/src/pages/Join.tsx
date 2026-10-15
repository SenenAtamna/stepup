"use client";

import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";
import { BrandMark } from "@/components/BrandMark";
import { AdminWhatsAppHelp } from "@/components/AdminWhatsAppHelp";
import { APP_PROFESSION_LABELS } from "@/utils/profession-form-config";
import {
  isValidPhone,
  DEFAULT_FREE_CHILD_LIMIT,
} from "@/lib/admin-catalog";
import { captureCampaignAttribution, trackCampaignEvent } from "@/lib/analytics";

const Join = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [profession, setProfession] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const hasTrackedNativeValidationFailure = useRef(false);

  useEffect(() => {
    captureCampaignAttribution();
    trackCampaignEvent("signup_form_view", { location: "join_form" });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profession) {
      trackCampaignEvent("signup_failed", { stage: "validation", reason: "missing_profession" });
      showError("יש לבחור מקצוע");
      return;
    }
    if (phone && !isValidPhone(phone)) {
      trackCampaignEvent("signup_failed", { stage: "validation", reason: "invalid_phone" });
      showError("יש למלא מספר טלפון תקין, למשל 050-1234567");
      return;
    }
    if (password.length < 8) {
      trackCampaignEvent("signup_failed", { stage: "validation", reason: "short_password" });
      showError("הסיסמה חייבת להכיל לפחות 8 תווים");
      return;
    }
    if (password !== passwordConfirmation) {
      trackCampaignEvent("signup_failed", { stage: "validation", reason: "password_mismatch" });
      showError("הסיסמאות אינן תואמות");
      return;
    }
    setLoading(true);
    trackCampaignEvent("signup_valid_submission", { location: "join_form" });
    try {
      const { data, error } = await invokeApi(
        "join-request",
        {
          full_name: fullName,
          email,
          phone,
          profession,
          password,
        },
        { allowAnon: true },
      );
      if (error || data?.error) {
        trackCampaignEvent("signup_failed", { stage: "request", reason: "api_error" });
        showError(data?.error || error?.message || "שגיאה בפתיחת החשבון");
        return;
      }
      setSent(true);
      trackCampaignEvent("signup_completed", { location: "join_form" });
      showSuccess("החשבון החינמי נפתח בהצלחה. כעת אפשר להיכנס עם פרטי הכניסה שהגדרתם.");
    } catch (err: any) {
      trackCampaignEvent("signup_failed", { stage: "request", reason: "unexpected_error" });
      showError(err.message || "שגיאה בלתי צפויה");
    } finally {
      setLoading(false);
    }
  };

  const handleNativeValidationFailure = () => {
    if (hasTrackedNativeValidationFailure.current) return;
    hasTrackedNativeValidationFailure.current = true;
    trackCampaignEvent("signup_failed", {
      stage: "validation",
      reason: "missing_required_field",
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8 font-sans" dir="rtl">
      <div className="max-w-xl mx-auto space-y-4 md:space-y-6">
        <div className="flex items-center justify-between">
          <button className="flex items-center gap-2 text-primary font-bold" onClick={() => navigate("/")}>
            <BrandMark className="h-8 w-8" />
            StepUp
          </button>
          <Button variant="outline" onClick={() => navigate("/auth")}>
            כניסה למערכת
          </Button>
        </div>

        <div>
           <h1 className="text-2xl md:text-3xl font-bold text-slate-900">הצטרפות למערכת</h1>
            <p className="text-slate-500 text-sm mt-2">
               פותחים חשבון חינמי קבוע לשימוש עם עד {DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים, ללא תשלום וללא תאריך תפוגה.
            </p>
            <p className="text-sm text-slate-600 mt-3">
              לפני שמתחילים:{" "}
              <button type="button" className="font-semibold text-primary hover:underline" onClick={() => navigate("/privacy")}>
                מרכז הפרטיות
              </button>
            </p>
        </div>

        {sent ? (
          <Card className="border-none">
            <CardContent className="p-6 space-y-3">
              <h2 className="text-lg font-bold">ההצטרפות הושלמה</h2>
               <p className="text-sm text-slate-600">
                   החשבון החינמי נפתח מיד וללא חיוב. אפשר להיכנס עכשיו עם האימייל והסיסמה שבחרתם —
                   אין סיסמה זמנית במייל. החשבון כולל עד {DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים ללא הגבלת זמן.
              </p>
              <Button onClick={() => navigate("/auth")}>חזרה לכניסה</Button>
            </CardContent>
          </Card>
        ) : (
          <Card className="border-none shadow-sm">
              <CardContent className="p-4 sm:p-6">
               <h2 className="text-lg font-bold text-slate-900 mb-4">פרטי ההצטרפות</h2>
              <form
                onSubmit={handleSubmit}
                onInvalidCapture={handleNativeValidationFailure}
                onChangeCapture={() => {
                  hasTrackedNativeValidationFailure.current = false;
                }}
                className="space-y-3 sm:space-y-4"
              >
                <div className="space-y-2">
                  <Label htmlFor="join-full-name">שם מלא</Label>
                  <Input id="join-full-name" value={fullName} onChange={(e) => setFullName(e.target.value)} required autoComplete="name" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="join-email">אימייל לכניסה</Label>
                  <Input
                    id="join-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                    dir="ltr"
                    className="text-left"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="join-phone">מספר טלפון (לא חובה)</Label>
                  <Input
                    id="join-phone"
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    dir="ltr"
                    className="text-left"
                    placeholder="050-1234567"
                    autoComplete="tel"
                  />
                </div>
                <div className="space-y-2">
                  <Label id="join-profession-label">מקצוע</Label>
                  <Select value={profession} onValueChange={setProfession}>
                    <SelectTrigger aria-labelledby="join-profession-label">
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
                  <Label htmlFor="join-password">סיסמה אישית</Label>
                  <Input
                    id="join-password"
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
                  <Label htmlFor="join-password-confirmation">אימות סיסמה</Label>
                  <Input
                    id="join-password-confirmation"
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
                <Button type="submit" className="w-full h-11" disabled={loading} aria-busy={loading}>
                  {loading ? (
                    <span className="inline-flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      פותחים חשבון...
                    </span>
                  ) : "הרשמה ופתיחת חשבון"}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        <Card className="border border-emerald-100 bg-emerald-50/50 shadow-sm">
          <CardContent className="space-y-2 p-4">
            <p className="text-sm font-semibold text-slate-800">
              ללא כרטיס אשראי — חשבון חינמי קבוע לעד {DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים.
            </p>
            <p className="text-sm leading-6 text-slate-600">
              אפשר להשתמש עבור המטופל בשם בדוי או בראשי תיבות, בהתאם לנהלים שלך.
            </p>
            <AdminWhatsAppHelp variant="link" preset="support" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default Join;
