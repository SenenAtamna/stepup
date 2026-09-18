import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2, Settings, Sparkles, Banknote, Check, X, CheckCircle2, History } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { invokeApi } from "@/lib/apiClient";
import { showSuccess, showError } from "@/utils/toast";
import { useSystemSettings } from "@/hooks/use-system-settings";
import type { MultiPatientUpgradeRequest, MultiPatientUpgradeRequestStatus } from "@/lib/models";
import {
  DEFAULT_FREE_CHILD_LIMIT,
  DEFAULT_MONTHLY_PRICE_PER_THERAPIST,
  DEFAULT_YEARLY_PRICE_PER_THERAPIST,
  SETTING_KEYS,
} from "@/lib/admin-catalog";

const AdminSettings = () => {
  const { settings, loading, refetch } = useSystemSettings();
  const [saving, setSaving] = useState(false);
  const [upgradeRequests, setUpgradeRequests] = useState<MultiPatientUpgradeRequest[]>([]);
  const [upgradeRequestsLoading, setUpgradeRequestsLoading] = useState(true);
  const [updatingRequestId, setUpdatingRequestId] = useState<string | null>(null);
  const [childLimit] = useState(String(DEFAULT_FREE_CHILD_LIMIT));
  const [monthlyPrice, setMonthlyPrice] = useState(String(DEFAULT_MONTHLY_PRICE_PER_THERAPIST));
  const [yearlyPrice, setYearlyPrice] = useState(String(DEFAULT_YEARLY_PRICE_PER_THERAPIST));
  const [paymentInstructions, setPaymentInstructions] = useState("");
  const [termsText, setTermsText] = useState("");

  const fetchUpgradeRequests = React.useCallback(async () => {
    setUpgradeRequestsLoading(true);
    try {
      const { data, error } = await invokeApi("admin/multi-patient-upgrade-requests", {
        action: "list",
      });
      if (error) throw error;
      setUpgradeRequests(Array.isArray(data?.requests) ? data.requests : []);
    } catch (error: any) {
      showError(error?.message || "לא ניתן לטעון את בקשות ההרחבה");
    } finally {
      setUpgradeRequestsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void fetchUpgradeRequests();
  }, [fetchUpgradeRequests]);

  const updateUpgradeRequest = async (
    request: MultiPatientUpgradeRequest,
    status: MultiPatientUpgradeRequestStatus,
  ) => {
    setUpdatingRequestId(request.id);
    try {
      const { data, error } = await invokeApi("admin/multi-patient-upgrade-requests", {
        action: "update",
        id: request.id,
        status,
      });
      if (error) throw error;
      if (!data?.request) throw new Error("תשובת השרת אינה תקינה");
      setUpgradeRequests((current) =>
        current.map((item) => (item.id === request.id ? data.request : item)),
      );
      showSuccess(
        status === "approved"
          ? "הבקשה אושרה"
          : status === "rejected"
            ? "הבקשה נדחתה"
            : "הבקשה סומנה כטופלה",
      );
    } catch (error: any) {
      showError(error?.message || "לא ניתן לעדכן את הבקשה");
      await fetchUpgradeRequests();
    } finally {
      setUpdatingRequestId(null);
    }
  };

  const requestStatusCopy: Record<string, { label: string; className: string }> = {
    pending: { label: "ממתינה", className: "bg-amber-100 text-amber-800" },
    approved: { label: "אושרה", className: "bg-blue-100 text-blue-800" },
    rejected: { label: "נדחתה", className: "bg-rose-100 text-rose-800" },
    resolved: { label: "טופלה", className: "bg-emerald-100 text-emerald-800" },
  };

  const decisionStatusLabel = (status: MultiPatientUpgradeRequestStatus) =>
    requestStatusCopy[status]?.label || status;

  const planLabel = (plan: MultiPatientUpgradeRequest["plan"]) =>
    plan === "annual" ? "שנתי — ₪490" : "חודשי — ₪49";

  const entitlementLabel = (request: MultiPatientUpgradeRequest) => {
    const expiry = request.current_subscription_expires_at
      ? new Date(request.current_subscription_expires_at).toLocaleDateString("he-IL")
      : "ללא תאריך תפוגה";
    return `${request.current_subscription_status || "free"} · ${expiry}`;
  };

  React.useEffect(() => {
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
    const limit = Number(childLimit);
    const monthly = Number(monthlyPrice);
    const yearly = Number(yearlyPrice);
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
        { key: SETTING_KEYS.freeChildLimit, value: String(DEFAULT_FREE_CHILD_LIMIT), updated_at: now },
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
        <p className="text-slate-500 text-sm mt-1">מדיניות גישה, מחיר ותשלום ידני</p>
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
                מדיניות גישה ומנוי
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="admin-settings-child-limit">מגבלת מטופלים בחשבון חינמי</Label>
                <Input
                  id="admin-settings-child-limit"
                  type="number"
                  min={DEFAULT_FREE_CHILD_LIMIT}
                  max={DEFAULT_FREE_CHILD_LIMIT}
                  value={childLimit}
                  disabled
                />
                <p className="text-xs text-slate-400">החשבון החינמי כולל עד {DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים ללא הגבלת זמן.</p>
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
              <CardTitle className="text-base font-bold flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-primary" />
                  בקשות הרחבת חשבון
                </span>
                {upgradeRequests.filter((request) => request.status === "pending").length > 0 ? (
                  <Badge className="bg-amber-100 text-amber-800">
                    {upgradeRequests.filter((request) => request.status === "pending").length} ממתינות
                  </Badge>
                ) : null}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-slate-500">
                כאן מנהלים את בקשות ההרחבה למסלול רב־מטופלים. אישור הבקשה אינו
                מחייב כרטיס ואינו מפעיל חיוב אוטומטי; לאחר בדיקת התשלום, הפעילו
                את החשבון דרך ניהול המנוי.
              </p>
              {upgradeRequestsLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-primary" />
                </div>
              ) : upgradeRequests.length === 0 ? (
                <div className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">
                  אין עדיין בקשות הרחבה.
                </div>
              ) : (
                <div className="space-y-3">
                  {upgradeRequests.map((request) => {
                    const status = requestStatusCopy[request.status] || {
                      label: request.status,
                      className: "bg-slate-100 text-slate-700",
                    };
                    const busy = updatingRequestId === request.id;
                    return (
                      <div key={request.id} className="rounded-xl border border-slate-200 p-4 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">
                              {request.therapist_name || "מטפל/ת ללא שם"}
                            </p>
                            <p className="text-xs text-slate-500 mt-1">
                              {request.therapist_profession || "מקצוע לא צוין"} · {planLabel(request.plan)}
                            </p>
                            <p className="text-xs text-slate-400 mt-1">
                              נשלחה: {new Date(request.created_at).toLocaleDateString("he-IL")}
                            </p>
                          </div>
                          <Badge className={status.className}>{status.label}</Badge>
                        </div>
                        <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                          זכאות בזמן הבקשה: {entitlementLabel(request)}
                          {request.current_payment_exempt ? " · פטור מתשלום" : ""}
                        </div>
                        {request.decision_history && request.decision_history.length > 0 ? (
                          <div className="rounded-lg border border-slate-200 bg-white px-3 py-3 text-xs text-slate-600">
                            <div className="flex items-center gap-1.5 font-bold text-slate-700">
                              <History className="h-3.5 w-3.5" />
                              היסטוריית החלטות
                            </div>
                            <div className="mt-2 space-y-2">
                              {request.decision_history.map((decision) => (
                                <div
                                  key={decision.id}
                                  className="border-r-2 border-slate-200 pr-2"
                                >
                                  <p className="font-medium text-slate-700">
                                    {decision.acted_by_name || "מנהל/ת המערכת"} ·{" "}
                                    {decisionStatusLabel(decision.prior_status)} →{" "}
                                    {decisionStatusLabel(decision.new_status)}
                                  </p>
                                  <p className="mt-0.5 text-slate-400">
                                    {new Date(decision.acted_at).toLocaleString("he-IL")}
                                  </p>
                                  {decision.admin_notes ? (
                                    <p className="mt-1 text-slate-500">{decision.admin_notes}</p>
                                  ) : null}
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}
                        <div className="flex flex-wrap gap-2">
                          {request.status === "pending" ? (
                            <>
                              <Button
                                size="sm"
                                onClick={() => updateUpgradeRequest(request, "approved")}
                                disabled={busy}
                                className="gap-1"
                              >
                                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                אשר
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => updateUpgradeRequest(request, "rejected")}
                                disabled={busy}
                                className="gap-1 text-rose-700 hover:text-rose-800"
                              >
                                <X className="w-3.5 h-3.5" />
                                דחה
                              </Button>
                            </>
                          ) : request.status === "approved" || request.status === "rejected" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => updateUpgradeRequest(request, "resolved")}
                              disabled={busy}
                              className="gap-1"
                            >
                              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                              סמן כטופלה
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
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
