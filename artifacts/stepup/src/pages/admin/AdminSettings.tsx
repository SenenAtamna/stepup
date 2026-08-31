import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Loader2, Settings, Sparkles, Banknote } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { showSuccess, showError } from "@/utils/toast";
import { useSystemSettings } from "@/hooks/use-system-settings";
import {
  DEFAULT_TRIAL_CHILD_LIMIT,
  DEFAULT_TRIAL_DAYS,
  DEFAULT_MONTHLY_PRICE_PER_THERAPIST,
  DEFAULT_YEARLY_PRICE_PER_THERAPIST,
  SETTING_KEYS,
} from "@/lib/admin-catalog";

const AdminSettings = () => {
  const { settings, loading, refetch } = useSystemSettings();
  const [saving, setSaving] = useState(false);
  const [trialDays, setTrialDays] = useState(String(DEFAULT_TRIAL_DAYS));
  const [childLimit, setChildLimit] = useState(String(DEFAULT_TRIAL_CHILD_LIMIT));
  const [monthlyPrice, setMonthlyPrice] = useState(String(DEFAULT_MONTHLY_PRICE_PER_THERAPIST));
  const [yearlyPrice, setYearlyPrice] = useState(String(DEFAULT_YEARLY_PRICE_PER_THERAPIST));
  const [paymentInstructions, setPaymentInstructions] = useState("");
  const [termsText, setTermsText] = useState("");

  React.useEffect(() => {
    setTrialDays(String(DEFAULT_TRIAL_DAYS));
    setChildLimit(String(DEFAULT_TRIAL_CHILD_LIMIT));
    setMonthlyPrice(
      settings.find((s) => s.key === SETTING_KEYS.monthlyPricePerTherapist)?.value ||
        String(DEFAULT_MONTHLY_PRICE_PER_THERAPIST),
    );
    setYearlyPrice(
      settings.find((s) => s.key === SETTING_KEYS.yearlyPricePerTherapist)?.value ||
        String(DEFAULT_YEARLY_PRICE_PER_THERAPIST),
    );
    setPaymentInstructions(settings.find((s) => s.key === SETTING_KEYS.paymentInstructions)?.value || "");
    setTermsText(settings.find((s) => s.key === SETTING_KEYS.termsText)?.value || "");
  }, [settings]);

  const handleSave = async () => {
    const days = Number(trialDays);
    const limit = Number(childLimit);
    const monthly = Number(monthlyPrice);
    const yearly = Number(yearlyPrice);
    if (!Number.isFinite(days) || days < 1) {
      showError("יש להזין מספר ימים תקין לתקופת הניסיון");
      return;
    }
    if (!Number.isFinite(limit) || limit < 1) {
      showError("יש להזין מגבלת מטופלים תקינה");
      return;
    }
    if (!Number.isFinite(monthly) || monthly < 0 || !Number.isFinite(yearly) || yearly < 0) {
      showError("יש להזין מחירים תקינים");
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const rows = [
        { key: SETTING_KEYS.trialDays, value: String(DEFAULT_TRIAL_DAYS), updated_at: now },
        { key: SETTING_KEYS.trialChildLimit, value: String(DEFAULT_TRIAL_CHILD_LIMIT), updated_at: now },
        { key: SETTING_KEYS.monthlyPricePerTherapist, value: String(Math.round(monthly)), updated_at: now },
        { key: SETTING_KEYS.yearlyPricePerTherapist, value: String(Math.round(yearly)), updated_at: now },
        { key: SETTING_KEYS.paymentInstructions, value: paymentInstructions, updated_at: now },
        { key: SETTING_KEYS.termsText, value: termsText, updated_at: now },
      ];
      const { error } = await supabase
        .from("system_settings")
        .upsert(rows, { onConflict: "key" });
      if (error) throw error;

      showSuccess("ההגדרות נשמרו בהצלחה!");
      refetch();
    } catch (e: any) {
      showError(e.message || "שגיאה בשמירת הגדרות");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">הגדרות מערכת</h1>
        <p className="text-slate-500 text-sm mt-1">מדיניות מנוי, ניסיון ותשלום ידני</p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : (
        <>
          <Card className="border-none">
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" />
                מדיניות ניסיון ומנוי
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="admin-settings-trial-days">ימי ניסיון ברירת מחדל</Label>
                <Input
                  id="admin-settings-trial-days"
                  type="number"
                  min={DEFAULT_TRIAL_DAYS}
                  max={DEFAULT_TRIAL_DAYS}
                  value={trialDays}
                  disabled
                />
                <p className="text-xs text-slate-400">מדיניות StepUp הקבועה היא 14 ימים לכל משתמש ניסיון חדש.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="admin-settings-child-limit">מגבלת מטופלים בניסיון</Label>
                <Input
                  id="admin-settings-child-limit"
                  type="number"
                  min={DEFAULT_TRIAL_CHILD_LIMIT}
                  max={DEFAULT_TRIAL_CHILD_LIMIT}
                  value={childLimit}
                  disabled
                />
                <p className="text-xs text-slate-400">מדיניות הניסיון הקבועה מאפשרת מטופל/ת פעיל/ה אחד/ת.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="admin-settings-monthly-price">מחיר חודשי למטפל (₪)</Label>
                <Input
                  id="admin-settings-monthly-price"
                  type="number"
                  min={0}
                  value={monthlyPrice}
                  onChange={(e) => setMonthlyPrice(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="admin-settings-yearly-price">מחיר שנתי למטפל (₪)</Label>
                <Input
                  id="admin-settings-yearly-price"
                  type="number"
                  min={0}
                  value={yearlyPrice}
                  onChange={(e) => setYearlyPrice(e.target.value)}
                />
                <p className="text-xs text-slate-400">המחירים מוצגים ב-popup, בהרשמה ובמסך התמחור.</p>
              </div>
            </CardContent>
          </Card>

          <Card className="border-none">
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Banknote className="w-4 h-4 text-primary" />
                הוראות תשלום (BIT / העברה בנקאית)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <Label htmlFor="admin-settings-payment-instructions">
                הטקסט שמוצג למטפלים בהרשמה וב-popup
              </Label>
              <Textarea
                id="admin-settings-payment-instructions"
                value={paymentInstructions}
                onChange={(e) => setPaymentInstructions(e.target.value)}
                rows={5}
                placeholder="לדוגמה: העברה בנקאית לחשבון... או תשלום ב-BIT למספר..."
              />
            </CardContent>
          </Card>

          <Card className="border-none">
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Settings className="w-4 h-4 text-primary" />
                תנאי שימוש
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <Label htmlFor="admin-settings-terms">טקסט תנאי שימוש</Label>
                <Textarea
                  id="admin-settings-terms"
                  value={termsText}
                  onChange={(e) => setTermsText(e.target.value)}
                  rows={6}
                  placeholder="הזן את תנאי השימוש כאן..."
                />
              </div>
            </CardContent>
          </Card>

          <div className="flex justify-end">
            <Button onClick={handleSave} disabled={saving} className="gap-2 h-11 text-base px-6">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              שמור הגדרות
            </Button>
          </div>
        </>
      )}
    </div>
  );
};

export default AdminSettings;
