import React from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight,
  BadgeCheck,
  BrainCircuit,
  Building2,
  CalendarDays,
  ChevronLeft,
  CreditCard,
  FolderOpen,
  IdCard,
  Loader2,
  Mail,
  Phone,
  Stethoscope,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AdminDataError } from "@/components/AdminDataError";
import { useTherapistFolder } from "@/hooks/use-therapist-folder";
import { paymentStatusLabel, subscriptionStatusLabel } from "@/lib/admin-catalog";

const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("he-IL") : "—";

const formatDateTime = (value?: string | null) =>
  value ? new Date(value).toLocaleString("he-IL") : "—";

const labelTask = (value: string) => (value === "initial_iep" ? "יצירת תל״א" : value);

const AdminTherapistFolder = () => {
  const navigate = useNavigate();
  const { therapistId } = useParams<{ therapistId: string }>();
  const { folder, loading, error, refetch } = useTherapistFolder(therapistId);

  if (loading) {
    return (
      <div className="min-h-[360px] flex items-center justify-center" dir="rtl">
        <Loader2 className="w-7 h-7 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !folder) {
    return (
      <div className="space-y-4" dir="rtl">
        <Button variant="ghost" className="gap-2" onClick={() => navigate("/admin/users")}>
          <ArrowRight className="w-4 h-4" /> חזרה למטפלים
        </Button>
        <AdminDataError message={error || "לא ניתן לטעון את תיק המטפל/ת"} onRetry={refetch} />
      </div>
    );
  }

  const { therapist, children, billingHistory, billingHistoryAvailable, aiUsage } = folder;
  const aiSummary = aiUsage.summary;

  return (
    <div className="space-y-5 pb-8" dir="rtl">
      <Button variant="ghost" className="gap-2 -mr-2" onClick={() => navigate("/admin/users")}>
        <ArrowRight className="w-4 h-4" /> חזרה לניהול מטפלים
      </Button>

      <Card className="overflow-hidden border-violet-100">
        <div className="bg-gradient-to-l from-violet-50 via-white to-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-12 h-12 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                <FolderOpen className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-semibold text-violet-700">תיק מטפל/ת</p>
                <h1 className="text-2xl font-bold text-slate-900 mt-1">{therapist.full_name || "ללא שם"}</h1>
                <p className="text-sm text-slate-500 mt-1">
                  {therapist.profession || "מקצוע לא צוין"}
                  {therapist.organization?.name ? ` · ${therapist.organization.name}` : ""}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline">{subscriptionStatusLabel(therapist.subscription_status || "free")}</Badge>
              {therapist.is_admin ? <Badge className="bg-rose-50 text-rose-700">מנהל/ת</Badge> : null}
            </div>
          </div>
        </div>
        <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-3 p-5">
          <Stat icon={<Users className="w-4 h-4" />} label="מטופלים" value={children.length.toString()} />
          <Stat icon={<BrainCircuit className="w-4 h-4" />} label="קריאות AI" value={aiSummary.eventCount.toString()} />
          <Stat icon={<BadgeCheck className="w-4 h-4" />} label="יצירות תל״א" value={aiSummary.generationCount.toString()} />
          <Stat icon={<CreditCard className="w-4 h-4" />} label="עלות AI" value={`$${aiSummary.totalCostUsd.toFixed(4)}`} dir="ltr" />
        </CardContent>
      </Card>

      <div className="grid lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader><CardTitle className="text-lg flex items-center gap-2"><IdCard className="w-5 h-5 text-violet-600" />פרטים אישיים ומקצועיים</CardTitle></CardHeader>
          <CardContent className="grid sm:grid-cols-2 gap-4 text-sm">
            <Info label="אימייל" value={therapist.email} icon={<Mail className="w-4 h-4" />} dir="ltr" />
            <Info label="טלפון" value={therapist.phone} icon={<Phone className="w-4 h-4" />} dir="ltr" />
            <Info label="מספר זהות" value={therapist.id_number} />
            <Info label="תאריך לידה" value={formatDate(therapist.birth_date)} />
            <Info label="מקצוע" value={therapist.profession} icon={<Stethoscope className="w-4 h-4" />} />
            <Info label="מספר רישיון" value={therapist.license_number} />
            <Info label="מוסד / מקום עבודה" value={therapist.institution} icon={<Building2 className="w-4 h-4" />} />
            <Info label="נוצר בתאריך" value={formatDate(therapist.created_at)} icon={<CalendarDays className="w-4 h-4" />} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-lg flex items-center gap-2"><CreditCard className="w-5 h-5 text-violet-600" />מנוי ותשלומים</CardTitle></CardHeader>
          <CardContent className="grid sm:grid-cols-2 gap-4 text-sm">
            <Info label="סטטוס מנוי" value={subscriptionStatusLabel(therapist.subscription_status || "free")} />
            <Info label="תוקף מנוי" value={formatDate(therapist.subscription_expires_at)} />
            <Info label="סטטוס תשלום" value={paymentStatusLabel(therapist.payment_status || "unpaid")} />
            <Info label="אמצעי תשלום" value={therapist.payment_method} />
            <Info label="פטור מתשלום" value={therapist.payment_exempt ? "כן" : "לא"} />
            <Info label="תוקף פטור" value={formatDate(therapist.payment_exempt_until)} />
            <div className="sm:col-span-2"><Info label="הערות תשלום" value={therapist.payment_notes || therapist.payment_exempt_reason} /></div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-lg flex items-center gap-2"><Users className="w-5 h-5 text-violet-600" />מטופלים משויכים</CardTitle></CardHeader>
        <CardContent>
          {children.length === 0 ? <p className="text-sm text-slate-500">אין מטופלים משויכים.</p> : (
            <div className="overflow-x-auto rounded-xl border border-slate-100">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-500"><tr>
                  <th className="p-3 text-right font-semibold">שם</th>
                  <th className="p-3 text-right font-semibold">גיל</th>
                  <th className="p-3 text-right font-semibold">מין</th>
                  <th className="p-3 text-right font-semibold">אבחנה</th>
                  <th className="p-3 text-right font-semibold">נוסף בתאריך</th>
                  <th className="p-3 text-right font-semibold">סטטוס</th>
                </tr></thead>
                <tbody className="divide-y divide-slate-100">{children.map((child) => (
                  <tr key={child.id}>
                    <td className="p-3 font-medium text-slate-800">{child.name}</td>
                    <td className="p-3 text-slate-500">{child.age ?? "—"}</td>
                    <td className="p-3 text-slate-500">{child.gender || "—"}</td>
                    <td className="p-3 text-slate-500">{child.diagnosis || "—"}</td>
                    <td className="p-3 text-slate-500">{formatDate(child.created_at)}</td>
                    <td className="p-3"><Badge variant="outline">{child.is_locked ? "נעול" : "פעיל"}</Badge></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-lg flex items-center gap-2"><BrainCircuit className="w-5 h-5 text-violet-600" />שימוש ב־AI</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat label="טוקנים" value={aiSummary.totalTokens.toLocaleString()} />
            <Stat label="קלט" value={aiSummary.totalInputTokens.toLocaleString()} />
            <Stat label="פלט" value={aiSummary.totalOutputTokens.toLocaleString()} />
            <Stat label="עלות" value={`$${aiSummary.totalCostUsd.toFixed(4)}`} dir="ltr" />
          </div>
          {aiUsage.events.length === 0 ? <p className="text-sm text-slate-500">אין עדיין שימוש ב־AI.</p> : (
            <div className="divide-y divide-slate-100">{aiUsage.events.map((event) => (
              <div key={event.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                <div><p className="font-semibold text-slate-800">{labelTask(event.task_type)}{event.child?.name ? ` · ${event.child.name}` : ""}</p>
                  <p className="text-xs text-slate-400">{event.model} · {formatDateTime(event.created_at)}{event.attempt > 1 ? ` · ניסיון ${event.attempt}` : ""}</p></div>
                <div className="text-left shrink-0" dir="ltr"><p className="font-semibold text-slate-700">{event.estimated_cost_usd === null ? "לא ידוע" : `$${event.estimated_cost_usd.toFixed(4)}`}</p><p className="text-xs text-slate-400">{event.total_tokens.toLocaleString()} tokens</p></div>
              </div>
            ))}</div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-lg flex items-center gap-2"><CalendarDays className="w-5 h-5 text-violet-600" />היסטוריית מנוי ותשלומים</CardTitle></CardHeader>
        <CardContent>
          {!billingHistoryAvailable ? <p className="text-sm text-slate-500">היסטוריית התשלומים אינה זמינה כרגע.</p> : billingHistory.length === 0 ? <p className="text-sm text-slate-500">אין עדיין פעולות שמורות.</p> : (
            <div className="space-y-2">{billingHistory.map((entry, index) => (
              <div key={String(entry.id || index)} className="rounded-lg bg-slate-50 p-3 text-sm flex flex-wrap justify-between gap-2">
                <span className="font-medium">{String(entry.action_type || "פעולת מנוי")}</span>
                <span className="text-slate-500">{String(entry.old_value || "—")} → {String(entry.new_value || "—")}</span>
                <span className="text-slate-400">{formatDateTime(String(entry.created_at || ""))}</span>
                {entry.notes ? <span className="w-full text-xs text-slate-500">{String(entry.notes)}</span> : null}
              </div>
            ))}</div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

function Stat({ icon, label, value, dir }: { icon?: React.ReactNode; label: string; value: string; dir?: "ltr" | "rtl" }) {
  return <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500 flex items-center gap-1">{icon}{label}</p><p className="font-bold text-slate-900 mt-1" dir={dir}>{value}</p></div>;
}

function Info({ label, value, icon, dir }: { label: string; value?: string | null; icon?: React.ReactNode; dir?: "ltr" | "rtl" }) {
  return <div><p className="text-xs text-slate-500 flex items-center gap-1">{icon}{label}</p><p className="font-medium text-slate-800 mt-1 break-words" dir={dir}>{value || "—"}</p></div>;
}

export default AdminTherapistFolder;