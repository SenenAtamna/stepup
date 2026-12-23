import React, { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Loader2, AlertTriangle, Clock, UserX, Building, Bell, UserPlus, Check, X, MessageCircle, Copy } from "lucide-react";
import { useSystemAlerts } from "@/hooks/use-system-alerts";
import { formatSignupAttributionLabel } from "@/lib/utm-attribution";
import { AdminDataError } from "@/components/AdminDataError";
import { showError, showSuccess } from "@/utils/toast";
import { invokeApi } from "@/lib/apiClient";
import { sendDirectEmailVerificationViaWhatsApp } from "@/lib/admin-help";
import { TableRowsSkeleton } from "@/components/ui/page-skeletons";

import type { LucideIcon } from "lucide-react";

const typeConfig: Record<string, { label: string; icon: LucideIcon; color: string }> = {
  expiring: { label: "מנוי עומד לפוג", icon: Clock, color: "bg-amber-50 text-amber-600" },
  inactive: { label: "מטפל לא פעיל", icon: UserX, color: "bg-slate-50 text-slate-600" },
  org_quota: { label: "ארגון במכסה", icon: Building, color: "bg-red-50 text-red-600" },
  new_user: { label: "משתמש חדש", icon: UserPlus, color: "bg-emerald-50 text-emerald-700" },
  ai_fallback: { label: "מעבר לגיבוי מובנה", icon: AlertTriangle, color: "bg-amber-50 text-amber-700" },
  ai_generation_failure: { label: "כשל בשירות AI", icon: AlertTriangle, color: "bg-red-50 text-red-700" },
  system_failure: { label: "כשל במערכת", icon: AlertTriangle, color: "bg-red-50 text-red-700" },
  client_crash: { label: "קריסת ממשק", icon: AlertTriangle, color: "bg-amber-50 text-amber-700" },
};
const ALERTS_PER_PAGE = 12;

function formatAlertDate(value: string): string {
  if (!value.includes("T")) return value.slice(0, 10) || "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10) || "-";
  return new Intl.DateTimeFormat("he-IL", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

const AdminAlerts = () => {
  const { alerts, signupSummary, loading, error, refetch, updateSignupAlert } = useSystemAlerts({
    refreshIntervalMs: 60_000,
  });
  const [savingAlertId, setSavingAlertId] = useState<string | null>(null);
  const [preparingWhatsAppAlertId, setPreparingWhatsAppAlertId] = useState<string | null>(null);
  const [verificationActionAlertId, setVerificationActionAlertId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "reviewed">("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  const sendTestEmail = async () => {
    setSendingTestEmail(true);
    try {
      const { error: requestError } = await invokeApi(
        "admin/system-alerts/test-email",
        {},
        { method: "POST" },
      );
      if (requestError) throw requestError;
      showSuccess("הודעת בדיקה נשלחה לכתובת מנהל המערכת");
    } catch (requestError) {
      showError(
        requestError instanceof Error
          ? requestError.message
          : "לא ניתן לשלוח הודעת בדיקה כרגע",
      );
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleWhatsAppVerification = async (alert: (typeof alerts)[number]) => {
    const whatsappWindow = window.open("about:blank", "_blank");
    if (!whatsappWindow) {
      showError("לא ניתן לפתוח חלון WhatsApp. בדוק שחסימת החלונות הקופצים כבויה.");
      return;
    }

    whatsappWindow.opener = null;
    setPreparingWhatsAppAlertId(alert.id);
    try {
      const { data, error: requestError } = await invokeApi(
        `admin/users/${encodeURIComponent(alert.target_id)}/verification-link`,
        {},
        { method: "POST" },
      );
      if (requestError) throw requestError;

      const verificationUrl =
        typeof data?.verificationUrl === "string" ? data.verificationUrl : "";
      const phone = typeof data?.phone === "string" ? data.phone : "";
      const expiresAt = typeof data?.expiresAt === "string" ? data.expiresAt : "";
      const whatsappUrl = verificationUrl && expiresAt
        ? sendDirectEmailVerificationViaWhatsApp(
            phone,
            alert.target_name,
            verificationUrl,
            expiresAt,
          )
        : null;
      if (!whatsappUrl) {
        whatsappWindow.close();
        throw new Error("לא ניתן להכין הודעת אימות WhatsApp עם הפרטים הקיימים");
      }

      whatsappWindow.location.href = whatsappUrl;
      showSuccess("נפתחה טיוטת WhatsApp לאימות החשבון בלבד. יש ללחוץ שם על שליחה.");
    } catch (sendError) {
      whatsappWindow.close();
      showError(
        sendError instanceof Error
          ? sendError.message
          : "לא ניתן להכין הודעת אימות כרגע",
      );
    } finally {
      setPreparingWhatsAppAlertId(null);
    }
  };

  const handleCopyVerificationLink = async (alert: (typeof alerts)[number]) => {
    setVerificationActionAlertId(alert.id);
    try {
      const { data, error: requestError } = await invokeApi(
        `admin/users/${encodeURIComponent(alert.target_id)}/verification-link`,
        {},
        { method: "POST" },
      );
      if (requestError) throw requestError;
      if (typeof data?.verificationUrl !== "string" || !data.verificationUrl) {
        throw new Error("לא ניתן ליצור קישור אימות");
      }
      if (!navigator.clipboard?.writeText) {
        throw new Error("העתקה ללוח אינה זמינה בדפדפן הזה");
      }
      await navigator.clipboard.writeText(data.verificationUrl);
      showSuccess("קישור האימות הועתק ללוח");
    } catch (copyError) {
      showError(copyError instanceof Error ? copyError.message : "לא ניתן להעתיק את קישור האימות");
    } finally {
      setVerificationActionAlertId(null);
    }
  };

  const handleManualVerification = async (alert: (typeof alerts)[number]) => {
    if (!window.confirm(`לאמת ידנית את כתובת האימייל של ${alert.target_name}?`)) return;
    setVerificationActionAlertId(alert.id);
    try {
      const { error: requestError } = await invokeApi(
        `admin/users/${encodeURIComponent(alert.target_id)}/verify-email-manually`,
        {},
        { method: "POST" },
      );
      if (requestError) throw requestError;
      showSuccess("כתובת האימייל אומתה ידנית");
      await refetch();
    } catch (verifyError) {
      showError(
        verifyError instanceof Error
          ? verifyError.message
          : "לא ניתן לאמת את כתובת האימייל כרגע",
      );
    } finally {
      setVerificationActionAlertId(null);
    }
  };

  const handleSignupAlertAction = async (
    id: string,
    action: "review" | "dismiss",
  ) => {
    setSavingAlertId(id);
    try {
      await updateSignupAlert(id, action);
      showSuccess(action === "review" ? "ההתראה סומנה כטופלה" : "ההתראה הוסרה");
    } catch (updateError) {
      showError(
        updateError instanceof Error
          ? updateError.message
          : "לא ניתן לעדכן את ההתראה כרגע",
      );
    } finally {
      setSavingAlertId(null);
    }
  };

  const signupMetrics = [
    { label: "סה״כ הרשמות", value: signupSummary?.total },
    { label: "נרשמו ב־30 הימים האחרונים", value: signupSummary?.last30Days },
    { label: "נרשמו ב־24 השעות האחרונות", value: signupSummary?.last24Hours },
  ];
  const filteredAlerts = alerts.filter((alert) => {
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "reviewed" ? alert.is_read : !alert.is_read);
    return matchesStatus && (typeFilter === "all" || alert.type === typeFilter);
  });
  const pageCount = Math.max(1, Math.ceil(filteredAlerts.length / ALERTS_PER_PAGE));
  const pageAlerts = filteredAlerts.slice((page - 1) * ALERTS_PER_PAGE, page * ALERTS_PER_PAGE);
  const alertTypes = [...new Set(alerts.map((alert) => alert.type))];

  useEffect(() => {
    setPage((current) => Math.min(current, pageCount));
  }, [pageCount]);

  const renderAlertActions = (alert: (typeof alerts)[number]) => {
    if (alert.type !== "new_user") return null;
    return (
      <div className="flex flex-wrap items-center gap-2">
        {alert.verification_status === "awaiting_verification" ? (
          <div className="flex flex-wrap items-center gap-2">
            {alert.whatsapp_phone_available ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9"
                  data-testid={`button-whatsapp-verification-${alert.id}`}
                  aria-label={`קישור אימות בוואטסאפ ל${alert.target_name}`}
                  title="פתיחת טיוטת WhatsApp תפעולית לאימות חשבון בלבד"
                  disabled={preparingWhatsAppAlertId === alert.id || verificationActionAlertId === alert.id}
                  onClick={() => void handleWhatsAppVerification(alert)}
                >
                  {preparingWhatsAppAlertId === alert.id ? (
                    <Loader2 className="ml-1 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <MessageCircle className="ml-1 h-3.5 w-3.5 text-emerald-700" />
                  )}
                  קישור אימות בוואטסאפ
                </Button>
                {!alert.has_whatsapp_consent ? (
                  <Badge
                    variant="outline"
                    className="text-[10px] font-normal text-slate-600"
                    data-testid={`verification-consent-note-${alert.id}`}
                  >
                    ללא סימון דיוור — אימות חשבון בלבד
                  </Badge>
                ) : null}
              </>
            ) : (
              <span className="text-xs text-slate-500">
                אין מספר טלפון ישראלי תקין בפרופיל
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-9"
              aria-label={`העתק קישור אימות ל${alert.target_name}`}
              disabled={verificationActionAlertId === alert.id || preparingWhatsAppAlertId === alert.id}
              onClick={() => void handleCopyVerificationLink(alert)}
            >
              {verificationActionAlertId === alert.id ? (
                <Loader2 className="ml-1 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Copy className="ml-1 h-3.5 w-3.5" />
              )}
              העתק קישור אימות
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9"
              aria-label={`אמת ידנית את האימייל של ${alert.target_name}`}
              disabled={verificationActionAlertId === alert.id || preparingWhatsAppAlertId === alert.id}
              onClick={() => void handleManualVerification(alert)}
            >
              <Check className="ml-1 h-3.5 w-3.5" />
              אמת ידנית
            </Button>
          </div>
        ) : null}
        {alert.is_read ? (
          <Badge className="bg-slate-100 text-slate-600">נבדקה</Badge>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled={savingAlertId === alert.id}
            onClick={() => void handleSignupAlertAction(
              alert.id.replace(/^new-user-/, ""),
              "review",
            )}
          >
            {savingAlertId === alert.id ? (
              <Loader2 className="ml-1 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="ml-1 h-3.5 w-3.5" />
            )}
            סמן כטופלה
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          disabled={savingAlertId === alert.id}
          onClick={() => void handleSignupAlertAction(
            alert.id.replace(/^new-user-/, ""),
            "dismiss",
          )}
        >
          <X className="ml-1 h-3.5 w-3.5" />
          הסר
        </Button>
      </div>
    );
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">התראות מערכת</h1>
          <p className="text-slate-500 text-sm mt-1">התראות שדורשות תשומת לב</p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => void sendTestEmail()}
            disabled={sendingTestEmail}
            className="h-10 text-sm"
            data-testid="button-test-system-alert-email"
          >
            {sendingTestEmail ? <Loader2 className="ml-1 h-4 w-4 animate-spin" /> : null}
            בדיקת אימייל
          </Button>
          <Button variant="outline" onClick={refetch} className="h-10 text-sm">
            רענן
          </Button>
        </div>
      </div>

      <section
        aria-label="סיכום הרשמות"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        data-testid="signup-summary"
      >
        {signupMetrics.map((metric) => (
          <Card key={metric.label} className="border-none">
            <CardContent className="p-4">
              <p className="text-sm text-slate-500">{metric.label}</p>
              <p className="mt-1 text-2xl font-bold text-slate-900" dir="ltr">
                {metric.value === undefined
                  ? "—"
                  : metric.value.toLocaleString("he-IL")}
              </p>
            </CardContent>
          </Card>
        ))}
      </section>
      <p className="text-xs text-slate-500">
        הספירה מבוססת על בקשות הצטרפות שאושרו ונקשרו לחשבון, כולל חשבונות שממתינים לאימות אימייל. היא אינה ספירת המרות שמטא מייחסת למודעות.
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-medium text-slate-700">
          סטטוס
          <select
            aria-label="סינון לפי סטטוס"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as typeof statusFilter);
              setPage(1);
            }}
            className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
          >
            <option value="all">כל הסטטוסים</option>
            <option value="open">דורשות טיפול</option>
            <option value="reviewed">טופלו</option>
          </select>
        </label>
        <label className="space-y-1 text-sm font-medium text-slate-700">
          סוג התראה
          <select
            aria-label="סינון לפי סוג התראה"
            value={typeFilter}
            onChange={(event) => {
              setTypeFilter(event.target.value);
              setPage(1);
            }}
            className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
          >
            <option value="all">כל הסוגים</option>
            {alertTypes.map((type) => (
              <option key={type} value={type}>{typeConfig[type]?.label || type}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-xs text-slate-500" aria-live="polite">
        מוצגות {pageAlerts.length} מתוך {filteredAlerts.length} התראות
      </p>

      <div className="space-y-3 md:hidden" data-testid="system-alert-mobile-cards">
        {loading ? (
          <Card><CardContent className="p-4 text-sm text-slate-500">טוען התראות…</CardContent></Card>
        ) : error ? (
          <Card><CardContent className="p-4"><AdminDataError message={error} onRetry={refetch} /></CardContent></Card>
        ) : filteredAlerts.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-center text-sm text-slate-500">
              {alerts.length === 0
                ? "אין התראות כרגע במערכת."
                : "אין התראות התואמות לסינון שנבחר."}
            </CardContent>
          </Card>
        ) : (
          pageAlerts.map((alert) => {
            const config = typeConfig[alert.type] || {
              label: alert.type,
              icon: AlertTriangle,
              color: "bg-slate-50 text-slate-600",
            };
            const Icon = config.icon;
            return (
              <Card
                key={alert.id}
                className="border border-slate-200 shadow-sm"
                data-testid={`mobile-system-alert-${alert.id}`}
              >
                <CardContent className="space-y-3 p-4">
                  <div className="flex min-w-0 items-center justify-between gap-3">
                    <Badge className={`${config.color} max-w-[70%] gap-1 whitespace-normal`}>
                      <Icon className="h-3 w-3 shrink-0" />
                      <span className="break-words">{config.label}</span>
                    </Badge>
                    <time className="shrink-0 text-xs text-slate-500">
                      {formatAlertDate(alert.created_at || "")}
                    </time>
                  </div>
                  <p
                    className="break-words whitespace-pre-wrap text-sm font-medium leading-6 text-slate-800"
                    data-testid={`mobile-system-alert-message-${alert.id}`}
                  >
                    {alert.message}
                  </p>
                  <div className="flex min-w-0 items-start gap-2 text-sm">
                    <span className="shrink-0 font-semibold text-slate-700">יעד:</span>
                    <span
                      className="min-w-0 break-words text-slate-600"
                      data-testid={`mobile-system-alert-target-${alert.id}`}
                    >
                      {alert.target_name || "—"}
                    </span>
                  </div>
                  {alert.type === "new_user" && alert.verification_status ? (
                    <Badge
                      className={
                        alert.verification_status === "verified"
                          ? "bg-emerald-50 text-emerald-700"
                          : alert.verification_status === "awaiting_verification"
                            ? "bg-amber-50 text-amber-700"
                            : "bg-slate-50 text-slate-600"
                      }
                    >
                      {alert.verification_status === "verified"
                        ? "האימייל אומת"
                        : alert.verification_status === "awaiting_verification"
                          ? "ממתין/ה לאימות"
                          : "מצב האימות לא זמין"}
                    </Badge>
                  ) : null}
                  {renderAlertActions(alert)}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      <Card className="hidden overflow-hidden border-none md:block">
        <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">סוג</TableHead>
                  <TableHead className="text-right">הודעה</TableHead>
                  <TableHead className="text-right">יעד</TableHead>
                  <TableHead className="text-right">אימות אימייל</TableHead>
                  <TableHead className="text-right">תאריך</TableHead>
                  <TableHead className="text-right">טיפול</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody aria-busy={loading} aria-label={loading ? "טוען תוכן" : undefined} data-testid={loading ? "table-rows-skeleton" : undefined}>
                {loading ? (
                  <TableRowsSkeleton columns={6} />
                ) : error ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8">
                      <AdminDataError message={error} onRetry={refetch} />
                    </TableCell>
                  </TableRow>
                ) : filteredAlerts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-16">
                      <div className="flex flex-col items-center justify-center gap-3">
                        <div className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-300">
                          <Bell className="w-6 h-6" />
                        </div>
                        <p className="text-slate-400 text-sm">
                          {alerts.length === 0
                            ? "אין התראות כרגע במערכת."
                            : "אין התראות התואמות לסינון שנבחר."}
                        </p>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  pageAlerts.map((alert) => {
                    const config = typeConfig[alert.type] || {
                      label: alert.type,
                      icon: AlertTriangle,
                      color: "bg-slate-50 text-slate-600",
                    };
                    const Icon = config.icon;
                    return (
                      <TableRow key={alert.id} data-testid={`system-alert-${alert.type}-${alert.id}`}>
                        <TableCell>
                          <Badge className={`${config.color} gap-1`}>
                            <Icon className="w-3 h-3" />
                            {config.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-medium text-sm">{alert.message}</TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{alert.target_name}</span>
                            {alert.type === "new_user" && alert.signupAttribution ? (
                              <Badge
                                variant="outline"
                                className="max-w-[220px] truncate border-sky-200 bg-sky-50 text-sky-800"
                                title={formatSignupAttributionLabel(alert.signupAttribution)}
                                aria-label={`מקור הגעה: ${formatSignupAttributionLabel(alert.signupAttribution)}`}
                                data-testid={`signup-attribution-alert-${alert.id}`}
                              >
                                {formatSignupAttributionLabel(alert.signupAttribution)}
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>
                          {alert.type === "new_user" && alert.verification_status ? (
                            <Badge
                              className={
                                alert.verification_status === "verified"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : alert.verification_status === "awaiting_verification"
                                    ? "bg-amber-50 text-amber-700"
                                    : "bg-slate-50 text-slate-600"
                              }
                            >
                              {alert.verification_status === "verified"
                                ? "האימייל אומת"
                                : alert.verification_status === "awaiting_verification"
                                  ? "ממתין/ה לאימות"
                                  : "מצב האימות לא זמין"}
                            </Badge>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>{formatAlertDate(alert.created_at || "")}</TableCell>
                        <TableCell>
                          {renderAlertActions(alert)}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
        </CardContent>
      </Card>
      {pageCount > 1 ? (
        <nav className="flex flex-wrap items-center justify-center gap-3" aria-label="דפדוף בהתראות">
          <Button
            variant="outline"
            size="sm"
            aria-label="לעמוד הקודם"
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            הקודם
          </Button>
          <span className="text-sm text-slate-600" aria-live="polite">
            עמוד {page} מתוך {pageCount}
          </span>
          <Button
            variant="outline"
            size="sm"
            aria-label="לעמוד הבא"
            disabled={page >= pageCount}
            onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
          >
            הבא
          </Button>
        </nav>
      ) : null}
    </div>
  );
};

export default AdminAlerts;
