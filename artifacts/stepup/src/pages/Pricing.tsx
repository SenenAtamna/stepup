"use client";

import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowRight, Check, HeartPulse, Loader2, Sparkles, Users } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { useTherapist } from '@/hooks/use-therapist';
import { supabase } from '@/lib/supabase';
import { invokeApi } from '@/lib/apiClient';
import { AdminWhatsAppHelp } from '@/components/AdminWhatsAppHelp';
import { showError, showSuccess } from '@/utils/toast';
import type {
  MultiPatientUpgradePlan,
  MultiPatientUpgradeRequest,
} from '@/lib/models';
import {
  DEFAULT_FREE_CHILD_LIMIT,
  MULTI_PATIENT_PRICING_COPY,
} from '@/lib/admin-catalog';

const PricingPage = () => {
  const navigate = useNavigate();
  const { therapist, refetch: refetchTherapist } = useTherapist();
  const freeChildLimit = DEFAULT_FREE_CHILD_LIMIT;
  const [plan, setPlan] = React.useState<MultiPatientUpgradePlan>("monthly");
  const [requests, setRequests] = React.useState<MultiPatientUpgradeRequest[]>([]);
  const [requestsLoading, setRequestsLoading] = React.useState(true);
  const [requesting, setRequesting] = React.useState(false);

  const fetchRequests = React.useCallback(async () => {
    setRequestsLoading(true);
    try {
      const { data, error } = await invokeApi("upgrade-requests", { action: "list" });
      if (error) throw error;
      setRequests(Array.isArray(data?.requests) ? data.requests : []);
    } catch (error: any) {
      showError(error?.message || "לא ניתן לטעון את סטטוס בקשת ההרחבה");
    } finally {
      setRequestsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (therapist) void fetchRequests();
  }, [therapist, fetchRequests]);

  const latestRequest = requests[0];

  const submitRequest = async () => {
    setRequesting(true);
    try {
      const { data, error } = await invokeApi("upgrade-requests", {
        action: "create",
        plan,
      });
      if (error) throw error;
      if (!data?.request) throw new Error("תשובת השרת אינה תקינה");
      setRequests((current) => [data.request, ...current]);
      showSuccess("הבקשה נשלחה למנהל המערכת");
    } catch (error: any) {
      if (error?.message) showError(error.message);
      else showError("לא ניתן לשלוח את הבקשה כרגע");
      await fetchRequests();
    } finally {
      setRequesting(false);
    }
  };

  const statusCopy: Record<string, { label: string; className: string }> = {
    pending: { label: "ממתינה לטיפול", className: "bg-amber-100 text-amber-800" },
    approved: { label: "אושרה — ממתינה להפעלה", className: "bg-blue-100 text-blue-800" },
    rejected: { label: "נדחתה", className: "bg-rose-100 text-rose-800" },
    resolved: { label: "טופלה", className: "bg-emerald-100 text-emerald-800" },
  };
  const planCopy = (value: MultiPatientUpgradePlan) =>
    value === "annual" ? MULTI_PATIENT_PRICING_COPY.yearly : MULTI_PATIENT_PRICING_COPY.monthly;

  useEffect(() => {
    const ensureSignedIn = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) navigate('/auth');
    };
    void ensureSignedIn();
  }, [navigate]);

  return (
    <DashboardLayout therapist={therapist} onProfileUpdate={refetchTherapist}>
      <div className="max-w-5xl mx-auto space-y-6 pb-16" dir="rtl">
        <Button variant="ghost" onClick={() => navigate('/dashboard')} className="gap-2 text-sm">
          <ArrowRight className="w-4 h-4" />
          חזרה לדאשבורד
        </Button>

        <Card className="border-none shadow-xl overflow-hidden bg-white">
          <div className="bg-primary text-white p-8 text-center space-y-3">
            <div className="mx-auto w-16 h-16 rounded-3xl bg-white/15 flex items-center justify-center">
              <Sparkles className="w-8 h-8" />
            </div>
             <h1 className="text-3xl md:text-4xl font-black">גישה חינמית קבועה</h1>
            <p className="text-white/80 text-sm md:text-base max-w-xl mx-auto">
               כל מטפל/ת יכול/ה להשתמש ב‑StepUp ללא הגבלת זמן ולנהל עד {freeChildLimit} מטופלים פעילים.
            </p>
          </div>

          <CardContent className="p-6 md:p-8 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-primary/5 p-5 border border-primary/10">
                <Users className="w-6 h-6 text-primary mb-3" />
                 <p className="font-bold text-slate-900">עד {freeChildLimit} מטופלים פעילים</p>
                 <p className="text-sm text-slate-500 mt-1">הגישה החינמית אינה מוגבלת בזמן.</p>
              </div>
              <div className="rounded-2xl bg-emerald-50 p-5 border border-emerald-100">
                <HeartPulse className="w-6 h-6 text-emerald-600 mb-3" />
                <p className="font-bold text-slate-900">כל הכלים פתוחים</p>
                 <p className="text-sm text-slate-500 mt-1">תיעוד, דוחות, יומן, כלים חכמים ותיק מטופל זמינים ללא תשלום.</p>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 p-5 space-y-3">
              {[
                 `אפשר לנהל עד ${freeChildLimit} מטופל פעיל`,
                 'אין תאריך תפוגה לחשבון',
                 'אין צורך בכרטיס אשראי או באמצעי תשלום',
                  'הגישה כוללת תיעוד, דוחות, יומן, כלים חכמים ותיק מטופל',
              ].map((item) => (
                <div key={item} className="flex items-center gap-2 text-sm text-slate-700">
                  <Check className="w-4 h-4 text-emerald-500" />
                  {item}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="border-none shadow-xl bg-white">
          <CardContent className="p-6 md:p-8">
            <div className="flex items-start gap-3">
              <Users className="w-6 h-6 text-primary mt-1 shrink-0" />
              <div>
                <h2 className="text-xl md:text-2xl font-black text-slate-900">
                  צריכים יותר מ־{freeChildLimit} מטופלים פעילים?
                </h2>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  הרחבת חשבון עולה {MULTI_PATIENT_PRICING_COPY.monthly} או {MULTI_PATIENT_PRICING_COPY.yearly}.
                  {MULTI_PATIENT_PRICING_COPY.annualSavings}
                </p>
                <p className="text-sm text-slate-500 mt-2">
                  {MULTI_PATIENT_PRICING_COPY.adminManaged} כדי לבקש הפעלה, פנו למנהל המערכת.
                </p>
                <div className="mt-5 rounded-2xl border border-primary/10 bg-primary/[0.03] p-4 space-y-4">
                  <div>
                    <p className="font-bold text-slate-900">שליחת בקשת הרחבה</p>
                    <p className="text-xs text-slate-500 mt-1">
                      בחרו מסלול. הבקשה תישמר במערכת, ללא חיוב באתר.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {([
                       { value: "monthly" as const, title: "חודשי", price: MULTI_PATIENT_PRICING_COPY.monthly },
                       { value: "annual" as const, title: "שנתי", price: MULTI_PATIENT_PRICING_COPY.yearly },
                    ]).map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setPlan(option.value)}
                        className={`rounded-xl border p-3 text-right transition-colors ${
                          plan === option.value
                            ? "border-primary bg-primary/10 ring-1 ring-primary"
                            : "border-slate-200 bg-white hover:border-primary/40"
                        }`}
                        aria-pressed={plan === option.value}
                      >
                         <span className="block text-sm font-bold text-slate-900">
                           יותר מ־{freeChildLimit} מטופלים פעילים · {option.title}
                         </span>
                         <span className="block text-xl font-black text-primary mt-2">{option.price}</span>
                         <span className="block text-xs text-slate-500 mt-1">
                           הרחבת חשבון, ללא חיוב אוטומטי באתר
                         </span>
                      </button>
                    ))}
                  </div>
                  <Button
                    type="button"
                    onClick={submitRequest}
                    disabled={requesting || latestRequest?.status === "pending"}
                    className="w-full sm:w-auto"
                  >
                    {requesting ? <Loader2 className="w-4 h-4 animate-spin ml-2" /> : null}
                    {latestRequest?.status === "pending" ? "בקשה ממתינה לטיפול" : "שליחת בקשת הרחבה"}
                  </Button>
                  {requestsLoading ? (
                    <p className="text-xs text-slate-500 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> טוען סטטוס בקשה…
                    </p>
                  ) : latestRequest ? (
                    <div className="rounded-xl bg-white border border-slate-200 p-3 text-sm space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-800">הבקשה האחרונה שלך</span>
                        <Badge className={statusCopy[latestRequest.status]?.className}>
                          {statusCopy[latestRequest.status]?.label || latestRequest.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500">
                        מסלול: {planCopy(latestRequest.plan)}
                      </p>
                      {latestRequest.status === "approved" ? (
                        <p className="text-xs text-blue-700">
                          האישור אינו מפעיל חיוב אוטומטי. מנהל המערכת ישלים את ההפעלה ידנית.
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                <div className="mt-4">
                  <AdminWhatsAppHelp preset="upgrade" label="בקשת הרחבה מול מנהל המערכת" />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default PricingPage;
