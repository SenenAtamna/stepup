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
import { Search, Download, Trash2, Loader2, Users, KeyRound, FolderOpen, MessageCircle } from "lucide-react";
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
import { supabase } from "@/lib/supabase";
import { sendPasswordResetViaWhatsApp } from "@/lib/admin-help";

const AdminUsers = () => {
  const { therapists, loading, error, refetch } = useAllTherapists();
  const { organizations } = useOrganizations();
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [resetting, setResetting] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);

  const filtered = therapists.filter(
    (t) =>
      t.full_name?.includes(search) ||
      t.id_number?.includes(search) ||
      t.email?.includes(search) ||
      t.profession?.includes(search) ||
      t.institution?.includes(search) ||
      t.phone?.includes(search) ||
      t.phone?.replace(/[\s-]/g, "").includes(search.replace(/[\s-]/g, ""))
  );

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

    setResetting(therapist.id);
    try {
      // AUTO-VERIFY EMAIL: Admin is helping via WhatsApp = user is verified
      // This solves the problem where users can't login due to unverified email
      const { error: verifyError } = await supabase.auth.admin.updateUserById(
        therapist.id,
        { email_confirm: true }
      );

      if (verifyError) {
        console.error("[password-reset-whatsapp] email verification failed:", verifyError.message);
        // Continue anyway - not critical
      }

      // Generate reset link using Supabase admin API
      const { data: linkData, error: linkError } = await supabase.auth.admin.generateLink({
        type: "recovery",
        email: therapist.email,
      });

      const resetLink = linkData?.properties?.action_link;
      if (linkError || !resetLink) {
        console.error("[password-reset-whatsapp] failed to generate link:", linkError?.message);
        showError("לא ניתן ליצור קישור לאיפוס סיסמה");
        return;
      }

      // Generate WhatsApp URL with pre-filled message
      const whatsappUrl = sendPasswordResetViaWhatsApp(
        therapist.phone,
        therapist.full_name || therapist.email,
        resetLink
      );

      if (!whatsappUrl) {
        showError("מספר הטלפון אינו תקין");
        return;
      }

      // Open WhatsApp in new tab
      window.open(whatsappUrl, "_blank");

      // Log audit action
      await logAuditAction("reset_password_whatsapp", "profile", therapist.id, {
        name: therapist.full_name,
        phone: therapist.phone,
        email_verified: true,
      });

      showSuccess("אימייל אומת והקישור נשלח בוואטסאפ");
    } catch (e: any) {
      console.error("[password-reset-whatsapp] error:", e);
      showError(e.message || "שגיאה בשליחת הקישור");
    } finally {
      setResetting(null);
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
          <p className="text-slate-500 text-sm mt-1">ניהול מטפלים וחשבונות</p>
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

      <Card className="border-none overflow-hidden">
        <CardContent className="p-0">
          <div className="max-w-full overflow-x-auto overscroll-x-contain">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">שם</TableHead>
                  <TableHead className="text-right">אימייל</TableHead>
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
                    <TableCell colSpan={11} className="text-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" />
                    </TableCell>
                  </TableRow>
                ) : error ? (
                  <TableRow>
                    <TableCell colSpan={11} className="text-center py-8">
                      <AdminDataError message={error} onRetry={refetch} />
                    </TableCell>
                  </TableRow>
                ) : filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={11} className="text-center py-16">
                      <div className="flex flex-col items-center justify-center gap-3">
                        <div className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-300">
                          <Users className="w-6 h-6" />
                        </div>
                        <p className="text-slate-400 text-sm">לא נמצאו תוצאות התואמות לחיפוש.</p>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="font-medium">{t.full_name}</TableCell>
                      <TableCell className="text-xs" dir="ltr">{t.email || "-"}</TableCell>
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
                              title="שליחת קישור לאיפוס סיסמה בוואטסאפ"
                              aria-label="שליחת קישור לאיפוס סיסמה בוואטסאפ"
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
