import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Search, Download, Trash2, Loader2, Users, KeyRound, FolderOpen, MessageCircle, Copy, Check } from "lucide-react";
import { useAllTherapists } from "@/hooks/use-all-therapists";
import { useOrganizations } from "@/hooks/use-organizations";
import { AddUserDialog } from "@/components/AddUserDialog";
import { EditUserSubscriptionDialog } from "@/components/EditUserSubscriptionDialog";
import { showSuccess, showError } from "@/utils/toast";
import { logAuditAction } from "@/lib/audit";
import ConfirmDeleteDialog from "@/components/ConfirmDeleteDialog";
import { AdminDataError } from "@/components/AdminDataError";
import {
  paymentStatusLabel,
  subscriptionStatusLabel,
} from "@/lib/admin-catalog";
import { invokeApi } from "@/lib/apiClient";
import {
  israeliPhoneToE164,
  sendDirectEmailVerificationViaWhatsApp,
  sendPasswordResetViaWhatsApp,
} from "@/lib/admin-help";
import { formatSignupAttributionLabel } from "@/lib/utm-attribution";
import { formatAppDate } from "@/lib/utils";

const AdminUsers = () => {
  const {
    therapists,
    loading,
    error,
    attributionError,
    pwaTelemetryAvailable,
    refetch,
  } = useAllTherapists();
  const { organizations } = useOrganizations();
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [resetting, setResetting] = useState<string | null>(null);
  const [verificationActionId, setVerificationActionId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const [pwaFilter, setPwaFilter] = useState<"all" | "installed" | "browser">("all");

  const filtered = therapists.filter((t) => {
    const isTherapist = !t.is_admin && Boolean(t.profession?.trim());
    const matchesPwa =
      pwaFilter === "all" ||
      (pwaFilter === "installed"
        ? Boolean(t.pwaInstalledAt)
        : isTherapist && !t.pwaInstalledAt);
    const normalizedSearch = search.replace(/[\s-]/g, "");
    const matchesSearch =
      t.full_name?.includes(search) ||
      t.id_number?.includes(search) ||
      t.email?.includes(search) ||
      t.profession?.includes(search) ||
      t.institution?.includes(search) ||
      t.phone?.includes(search) ||
      t.phone?.replace(/[\s-]/g, "").includes(normalizedSearch);
    return matchesPwa && Boolean(matchesSearch);
  });

  const handleDelete = async (id: string) => {
    setDeleting(id);
    try {
      const { error } = await invokeApi("admin/delete-user", {
        user_id: id,
      });
      if (error) {
        showError(error.message);
      } else {
        showSuccess("המשתמש נמחק בהצלחה");
        await refetch();
      }
    } catch (e: any) {
      showError(e.message);
    } finally {
      setDeleting(null);
    }
  };

  const handleResetPassword = async (therapist: (typeof therapists)[number]) => {
    if (!therapist.email) {
      showError("למשתמש אין כתובת אימייל");
      return;
    }
    setResetting(therapist.id);
    try {
      const { error } = await invokeApi("admin/reset-password", {
        user_id: therapist.id,
      });
      if (error) {
        showError(error.message);
        return;
      }
      await logAuditAction("reset_password", "profile", therapist.id, {
        name: therapist.full_name,
        email: therapist.email,
      });
      showSuccess("קישור לאיפוס סיסמה נשלח לאימייל של המשתמש");
    } catch (e: any) {
      showError(e.message || "שגיאה בשליחת קישור איפוס");
    } finally {
      setResetting(null);
    }
  };

  const handleResetPasswordWhatsApp = async (therapist: (typeof therapists)[number]) => {
    if (!therapist.phone) {
      showError("למשתמש אין מספר טלפון");
      return;
    }
    if (!therapist.email) {
      showError("למשתמש אין כתובת אימייל (נדרש ליצירת הקישור)");
      return;
    }

    const whatsappWindow = window.open("about:blank", "_blank");
    if (!whatsappWindow) {
      showError("לא ניתן לפתוח חלון WhatsApp. בדוק שחסימת החלונות הקופצים כבויה.");
      return;
    }
    whatsappWindow.opener = null;

    setResetting(therapist.id);
    try {
      const { data, error } = await invokeApi("admin/reset-password-whatsapp", {
        user_id: therapist.id,
      });
      if (error) {
        whatsappWindow.close();
        showError(error.message);
        return;
      }
      if (
        typeof data?.reset_link !== "string" ||
        !data.reset_link.trim() ||
        typeof data?.phone !== "string"
      ) {
        whatsappWindow.close();
        showError("לא ניתן ליצור קישור לאיפוס סיסמה");
        return;
      }

      const whatsappUrl = sendPasswordResetViaWhatsApp(
        data.phone,
        data?.full_name || therapist.full_name || therapist.email,
        data.reset_link,
      );

      if (!whatsappUrl) {
        whatsappWindow.close();
        showError("מספר הטלפון אינו תקין");
        return;
      }

      whatsappWindow.location.href = whatsappUrl;
      showSuccess("נפתחה טיוטת WhatsApp. יש ללחוץ על שליחה כדי להעביר את הקישור.");
    } catch (e: any) {
      whatsappWindow.close();
      showError(e.message || "שגיאה בשליחת הקישור");
    } finally {
      setResetting(null);
    }
  };

  const handleWhatsAppVerification = async (therapist: (typeof therapists)[number]) => {
    const whatsappWindow = window.open("about:blank", "_blank");
    if (!whatsappWindow) {
      showError("לא ניתן לפתוח חלון WhatsApp. בדוק שחסימת החלונות הקופצים כבויה.");
      return;
    }
    whatsappWindow.opener = null;
    setVerificationActionId(therapist.id);
    try {
      const { data, error } = await invokeApi(
        `admin/users/${encodeURIComponent(therapist.id)}/verification-link`,
        {},
        { method: "POST" },
      );
      if (error) throw error;
      if (
        typeof data?.verificationUrl !== "string" ||
        typeof data?.expiresAt !== "string" ||
        typeof data?.phone !== "string"
      ) {
        throw new Error("לא ניתן להכין קישור אימות WhatsApp");
      }
      const whatsappUrl = sendDirectEmailVerificationViaWhatsApp(
        data.phone,
        therapist.full_name,
        data.verificationUrl,
        data.expiresAt,
      );
      if (!whatsappUrl) throw new Error("מספר הטלפון הישראלי אינו תקין");
      whatsappWindow.location.href = whatsappUrl;
      showSuccess("נפתחה טיוטת WhatsApp לאימות החשבון בלבד. יש ללחוץ שם על שליחה.");
    } catch (error) {
      whatsappWindow.close();
      showError(error instanceof Error ? error.message : "לא ניתן להכין קישור אימות כרגע");
    } finally {
      setVerificationActionId(null);
    }
  };

  const handleCopyVerificationLink = async (therapist: (typeof therapists)[number]) => {
    setVerificationActionId(therapist.id);
    try {
      const { data, error } = await invokeApi(
        `admin/users/${encodeURIComponent(therapist.id)}/verification-link`,
        {},
        { method: "POST" },
      );
      if (error) throw error;
      if (typeof data?.verificationUrl !== "string" || !data.verificationUrl) {
        throw new Error("לא ניתן ליצור קישור אימות");
      }
      if (!navigator.clipboard?.writeText) {
        throw new Error("העתקה ללוח אינה זמינה בדפדפן הזה");
      }
      await navigator.clipboard.writeText(data.verificationUrl);
      showSuccess("קישור האימות הועתק ללוח");
    } catch (error) {
      showError(error instanceof Error ? error.message : "לא ניתן להעתיק את קישור האימות");
    } finally {
      setVerificationActionId(null);
    }
  };

  const handleManualVerification = async (therapist: (typeof therapists)[number]) => {
    if (!window.confirm(`לאמת ידנית את כתובת האימייל של ${therapist.full_name}?`)) return;
    setVerificationActionId(therapist.id);
    try {
      const { error } = await invokeApi(
        `admin/users/${encodeURIComponent(therapist.id)}/verify-email-manually`,
        {},
        { method: "POST" },
      );
      if (error) throw error;
      showSuccess("כתובת האימייל אומתה ידנית");
      await refetch();
    } catch (error) {
      showError(error instanceof Error ? error.message : "לא ניתן לאמת את כתובת האימייל כרגע");
    } finally {
      setVerificationActionId(null);
    }
  };

  const exportCSV = () => {
    const headers = [
      "שם",
      "אימייל",
      "טלפון",
      "מספר זהות",
      "מקצוע",
      "ארגון",
      "מטופלים",
      "סטטוס מנוי",
      "סטטוס תשלום",
      "פטור",
    ];
    const rows = filtered.map((t) => [
      t.full_name,
      t.email || "",
      t.phone || "",
      t.id_number,
      t.profession || "",
      t.organization_name || "פרטי",
      t.child_count,
      subscriptionStatusLabel(t.subscription_status),
      paymentStatusLabel(t.payment_status),
      t.payment_exempt ? "כן" : "לא",
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "therapists.csv";
    a.click();
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex min-w-0 flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900">ניהול משתמשים</h1>
          <p className="text-slate-500 text-sm mt-1">ניהול מטפלים וחשבונות · WhatsApp נפתחת כטיוטה; יש ללחוץ על שליחה.</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <div className="flex-1 sm:flex-none [&>button]:w-full sm:[&>button]:w-auto"><AddUserDialog organizations={organizations} onSuccess={refetch} /></div>
          <Button variant="outline" className="flex-1 gap-2 h-10 text-sm sm:flex-none" onClick={exportCSV}>
            <Download className="w-4 h-4" />
            ייצוא CSV
          </Button>
        </div>
      </div>

      <div className="relative">
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <Input
          placeholder="חיפוש לפי שם, טלפון, אימייל, תז, מקצוע..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pr-10"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2" aria-label="סינון לפי התקנת PWA">
        <span className="text-xs text-slate-500">סטטוס אפליקציה:</span>
        {([
          ["all", "הכל"],
          ["installed", "התקינו PWA"],
          ["browser", "דפדפן בלבד"],
        ] as const).map(([value, label]) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={pwaFilter === value ? "default" : "outline"}
            aria-pressed={pwaFilter === value}
            disabled={!pwaTelemetryAvailable}
            onClick={() => setPwaFilter(value)}
            data-testid={`pwa-filter-${value}`}
          >
            {label}
          </Button>
        ))}
        {!pwaTelemetryAvailable ? (
          <span className="text-xs text-slate-400" role="status">
            נתוני התקנה אינם זמינים כרגע
          </span>
        ) : null}
      </div>
      {attributionError ? (
        <p className="text-sm text-amber-800" role="status" data-testid="status-attribution-unavailable">
          {attributionError}
        </p>
      ) : null}

      <Card className="border-none overflow-hidden">
        <CardContent className="p-0">
          {!loading && !error && filtered.length === 0 ? (
            <div
              className="box-border flex min-h-52 w-full min-w-0 items-center justify-center px-4 py-16 text-center"
              role="status"
              data-testid="admin-users-empty-state"
            >
              <div className="flex flex-col items-center justify-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-50 text-slate-300">
                  <Users className="h-6 w-6" />
                </div>
                <p className="text-sm text-slate-400">לא נמצאו תוצאות התואמות לחיפוש.</p>
              </div>
            </div>
          ) : (
            <div className="max-w-full overflow-x-auto overscroll-x-contain">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">שם</TableHead>
                  <TableHead className="text-right">אימייל</TableHead>
                  <TableHead className="text-right">אימות אימייל</TableHead>
                  <TableHead className="text-right">טלפון</TableHead>
                  <TableHead className="text-right">מספר זהות</TableHead>
                  <TableHead className="text-right">מקצוע</TableHead>
                  <TableHead className="text-right">ארגון</TableHead>
                  <TableHead className="text-right">מטופלים</TableHead>
                  <TableHead className="text-right">מנוי</TableHead>
                  <TableHead className="text-right">תשלום</TableHead>
                  <TableHead className="text-right">מנהל</TableHead>
                  <TableHead className="text-right">פעולות</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={12} className="text-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" />
                    </TableCell>
                  </TableRow>
                ) : error ? (
                  <TableRow>
                    <TableCell colSpan={12} className="text-center py-8">
                      <AdminDataError message={error} onRetry={refetch} />
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="font-medium">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>{t.full_name}</span>
                          {pwaTelemetryAvailable &&
                          (t.pwaInstalledAt || (!t.is_admin && t.profession?.trim())) ? (
                            t.pwaInstalledAt ? (
                              <Badge
                                className="bg-teal-50 text-teal-800"
                                title={
                                  t.pwaLastStandaloneAt
                                    ? `שימוש אחרון: ${formatAppDate(t.pwaLastStandaloneAt)}`
                                    : "האפליקציה הותקנה, אך טרם נרשם פתיחה במצב אפליקציה"
                                }
                                data-testid={`pwa-status-${t.id}`}
                              >
                                PWA ·{" "}
                                {t.pwaPlatform === "ios"
                                  ? "iPhone"
                                  : t.pwaPlatform === "android"
                                    ? "Android"
                                    : "מחשב"}
                                {t.pwaLastStandaloneAt
                                  ? ` · ${formatAppDate(t.pwaLastStandaloneAt)}`
                                  : " · הותקן"}
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="border-slate-200 bg-slate-50 text-slate-600"
                                data-testid={`pwa-status-${t.id}`}
                              >
                                דפדפן בלבד
                              </Badge>
                            )
                          ) : null}
                          {t.signupAttribution ? (
                            <Badge
                              variant="outline"
                              className="max-w-[220px] truncate border-sky-200 bg-sky-50 text-sky-800"
                              title={formatSignupAttributionLabel(t.signupAttribution)}
                              aria-label={`מקור הגעה: ${formatSignupAttributionLabel(t.signupAttribution)}`}
                              data-testid={`signup-attribution-badge-${t.id}`}
                            >
                              {formatSignupAttributionLabel(t.signupAttribution)}
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs" dir="ltr">{t.email || "-"}</TableCell>
                      <TableCell>
                        {t.email_verified === true ? (
                          <Badge className="bg-emerald-50 text-emerald-700">אומת</Badge>
                        ) : t.email_verified === false ? (
                          <Badge className="bg-amber-50 text-amber-700">ממתין לאימות</Badge>
                        ) : (
                          <Badge variant="outline">לא זמין</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-xs" dir="ltr">{t.phone || "-"}</TableCell>
                      <TableCell>{t.id_number}</TableCell>
                      <TableCell>{t.profession || "-"}</TableCell>
                      <TableCell>{t.organization_name || "פרטי"}</TableCell>
                      <TableCell>{t.child_count}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{subscriptionStatusLabel(t.subscription_status)}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{paymentStatusLabel(t.payment_status)}</Badge>
                      </TableCell>
                      <TableCell>
                        {t.is_admin ? (
                          <Badge className="bg-rose-50 text-rose-700">מנהל</Badge>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          {t.email_verified === false ? (
                            <>
                              {israeliPhoneToE164(t.phone || "") ? (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 w-8 p-0"
                                    onClick={() => void handleWhatsAppVerification(t)}
                                    disabled={deleting === t.id || resetting === t.id || verificationActionId === t.id}
                                    title="פתיחת טיוטת אימות חשבון בלבד בוואטסאפ"
                                    aria-label={`קישור אימות בוואטסאפ ל${t.full_name}`}
                                  >
                                    {verificationActionId === t.id ? (
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                      <MessageCircle className="w-4 h-4 text-emerald-600" />
                                    )}
                                  </Button>
                                  {!t.has_whatsapp_consent ? (
                                    <span
                                      className="max-w-28 text-[10px] leading-tight text-slate-500"
                                      data-testid={`verification-consent-note-${t.id}`}
                                    >
                                      ללא סימון דיוור — אימות חשבון בלבד
                                    </span>
                                  ) : null}
                                </>
                              ) : null}
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0"
                                onClick={() => void handleCopyVerificationLink(t)}
                                disabled={deleting === t.id || resetting === t.id || verificationActionId === t.id}
                                title="העתקת קישור אימות"
                                aria-label={`העתק קישור אימות ל${t.full_name}`}
                              >
                                {verificationActionId === t.id ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Copy className="w-4 h-4 text-slate-600" />
                                )}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0"
                                onClick={() => void handleManualVerification(t)}
                                disabled={deleting === t.id || resetting === t.id || verificationActionId === t.id}
                                title="אימות ידני של כתובת האימייל"
                                aria-label={`אמת ידנית את האימייל של ${t.full_name}`}
                              >
                                <Check className="w-4 h-4 text-emerald-700" />
                              </Button>
                            </>
                          ) : null}
                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 text-violet-700 border-violet-200"
                          >
                            <Link to={`/admin/therapist/${t.id}`} title="פתיחת תיק מטפל/ת">
                              <FolderOpen className="w-4 h-4" />
                              <span className="hidden lg:inline">תיק מטפל</span>
                            </Link>
                          </Button>
                          <EditUserSubscriptionDialog therapist={t} onSuccess={refetch} />
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            onClick={() => handleResetPassword(t)}
                            disabled={deleting === t.id || resetting === t.id || !t.email}
                            title="שליחת קישור לאיפוס סיסמה באימייל"
                            aria-label="שליחת קישור לאיפוס סיסמה באימייל"
                          >
                            {resetting === t.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <KeyRound className="w-4 h-4 text-amber-600" />
                            )}
                          </Button>
                          {t.phone ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 p-0"
                              onClick={() => handleResetPasswordWhatsApp(t)}
                              disabled={deleting === t.id || resetting === t.id || !t.email || !t.phone}
                              title="פתיחת טיוטת קישור לאיפוס בוואטסאפ; יש ללחוץ על שליחה"
                              aria-label="פתיחת טיוטת קישור לאיפוס בוואטסאפ; יש ללחוץ על שליחה"
                            >
                              {resetting === t.id ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <MessageCircle className="w-4 h-4 text-emerald-600" />
                              )}
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            onClick={() => setPendingDelete({ id: t.id, name: t.full_name })}
                            disabled={deleting === t.id}
                            title="מחיקת משתמש"
                            aria-label="מחיקת משתמש"
                          >
                            {deleting === t.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Trash2 className="w-4 h-4 text-red-400" />
                            )}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDeleteDialog
        open={!!pendingDelete}
        onOpenChange={(open) => { if (!open) setPendingDelete(null); }}
        title="מחיקת משתמש"
        description={`האם אתה בטוח שברצונך למחוק את המשתמש "${pendingDelete?.name || ""}"? פעולה זו אינה הפיכה.`}
        onConfirm={async () => {
          if (!pendingDelete) return;
          await handleDelete(pendingDelete.id);
        }}
      />
    </div>
  );
};

export default AdminUsers;
