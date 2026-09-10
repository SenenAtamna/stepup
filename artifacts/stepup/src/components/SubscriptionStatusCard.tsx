import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock3, CreditCard, ShieldCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Therapist } from "@/lib/models";
import {
  paymentMethodLabel,
  paymentStatusLabel,
  subscriptionStatusLabel,
} from "@/lib/admin-catalog";
import { remainingSubscriptionDays } from "@/lib/subscription";
import { formatAppDate } from "@/lib/utils";

interface SubscriptionStatusCardProps {
  therapist: Therapist;
}

export default function SubscriptionStatusCard({ therapist }: SubscriptionStatusCardProps) {
  const [, setClock] = useState(0);
  useEffect(() => {
    const interval = window.setInterval(() => setClock((value) => value + 1), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const daysLeft = remainingSubscriptionDays(therapist.subscriptionExpiresAt);
  const isTrial = therapist.subscriptionStatus === "trial";
  const isFree = therapist.subscriptionStatus === "free";
  const isPaid = therapist.paymentStatus === "paid";
  const paymentLabel = isFree
    ? "ללא תשלום"
    : therapist.paymentExempt
    ? "פטור מתשלום"
    : therapist.paymentStatus
      ? paymentStatusLabel(therapist.paymentStatus)
      : "טרם עודכן";
  const paymentClass = isFree || therapist.paymentExempt || isPaid
    ? "bg-emerald-50 text-emerald-700 border-emerald-100"
    : therapist.paymentStatus === "pending"
      ? "bg-amber-50 text-amber-800 border-amber-100"
      : "bg-rose-50 text-rose-700 border-rose-100";

  return (
    <Card className="border-none shadow-sm overflow-hidden" dir="rtl">
      <CardContent className="p-4 md:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-4">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              {therapist.paymentExempt ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <CreditCard className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500">סטטוס חשבון ותשלום</p>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <h2 className="font-bold text-slate-900">
                  {subscriptionStatusLabel(therapist.subscriptionStatus)}
                </h2>
                <span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${paymentClass}`}>
                  {paymentLabel}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                 {isFree
                   ? "זהו חשבון חינמי קבוע עם מטופל פעיל אחד."
                   : isTrial
                   ? "זהו חשבון ניסיון ללא חיוב אוטומטי. תשלום וגישה מורחבת יופעלו רק לאחר אישור מנהל המערכת."
                   : therapist.paymentExempt
                  ? "הגישה שלך אינה תלויה בתשלום."
                  : therapist.paymentStatus === "unpaid"
                    ? "התשלום עדיין לא עודכן במערכת."
                    : therapist.paymentStatus === "pending"
                      ? "התשלום ממתין לאישור מנהל המערכת."
                      : isPaid
                        ? `אמצעי תשלום: ${paymentMethodLabel(therapist.paymentMethod)}`
                        : "אם משהו לא מעודכן, פנה למנהל המערכת."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 min-w-[145px]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <Clock3 className="w-3.5 h-3.5 text-primary" />
                זמן שנותר
              </div>
              <p className="font-bold text-slate-900 mt-1">
                {isFree
                  ? "ללא תאריך תפוגה"
                  : daysLeft === null
                  ? "לא הוגדר"
                  : daysLeft === 0
                    ? "מסתיים היום"
                    : `${daysLeft} ${daysLeft === 1 ? "יום" : "ימים"}`}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 min-w-[145px]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                {isFree || therapist.paymentExempt || isPaid ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                )}
                תוקף
              </div>
              <p className="font-bold text-slate-900 mt-1">
                {isFree
                  ? "קבוע"
                  : therapist.subscriptionExpiresAt
                  ? `עד ${formatAppDate(
                      /^\d{4}-\d{2}-\d{2}$/.test(therapist.subscriptionExpiresAt)
                        ? `${therapist.subscriptionExpiresAt}T12:00:00`
                        : therapist.subscriptionExpiresAt,
                    )}`
                  : isTrial
                    ? "טרם הוגדר"
                    : "ללא תאריך"}
              </p>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}