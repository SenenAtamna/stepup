"use client";

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Users, MailPlus, Trash2, ShieldCheck, Loader2, RefreshCw, XCircle, ArrowLeftRight } from 'lucide-react';
import { showSuccess, showError } from '@/utils/toast';
import { useChildShares, useChildShareMutations } from '@/hooks/use-child-shares';
import { Skeleton } from "@/components/ui/skeleton";
import { ChildShareStatus } from '@/lib/child-sharing';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface CollaboratorsDialogProps {
  childId: string;
  childName: string;
}

const statusConfig: Record<ChildShareStatus, { label: string; colorClass: string }> = {
  pending: { label: 'ממתין לאישור', colorClass: 'text-amber-600 bg-amber-50 border-amber-200' },
  accepted: { label: 'אושר', colorClass: 'text-green-600 bg-green-50 border-green-200' },
  expired: { label: 'פג תוקף', colorClass: 'text-red-600 bg-red-50 border-red-200' },
  cancelled: { label: 'בוטל', colorClass: 'text-slate-500 bg-slate-50 border-slate-200' },
  revoked: { label: 'הוסר', colorClass: 'text-slate-500 bg-slate-50 border-slate-200' },
};

const CollaboratorsDialog = ({ childId, childName }: CollaboratorsDialogProps) => {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [transferTarget, setTransferTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const { data, isLoading, isError } = useChildShares(childId);
  const { invite, resend, cancel, revoke, transfer } = useChildShareMutations(childId);

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      showError("אנא הזן כתובת אימייל תקינה");
      return;
    }

    invite.mutate(email.trim(), {
      onSuccess: () => {
        showSuccess("הזמנה נשלחה בהצלחה");
        setEmail("");
      },
      onError: (err: any) => {
        showError(err.message || "שגיאה בשליחת הזמנה");
      }
    });
  };

  const handleResend = (id: string) => {
    resend.mutate(id, {
      onSuccess: () => showSuccess("הזמנה נשלחה מחדש"),
      onError: (err: any) => showError(err.message || "שגיאה בשליחה חוזרת"),
    });
  };

  const handleCancel = (id: string) => {
    cancel.mutate(id, {
      onSuccess: () => showSuccess("הזמנה בוטלה"),
      onError: (err: any) => showError(err.message || "שגיאה בביטול הזמנה"),
    });
  };

  const handleRevoke = (collaboratorId: string) => {
    revoke.mutate(collaboratorId, {
      onSuccess: () => showSuccess("גישת המטפל הוסרה"),
      onError: (err: any) => showError(err.message || "שגיאה בהסרת גישה"),
    });
  };

  const handleTransfer = () => {
    if (!transferTarget) return;
    transfer.mutate(transferTarget.id, {
      onSuccess: () => {
        showSuccess("הבעלות בתיק הועברה בהצלחה");
        setTransferTarget(null);
        setOpen(false);
      },
      onError: (err: any) => {
        showError(err.message || "לא ניתן להעביר את הבעלות כרגע");
      },
    });
  };

  const hasContent = data && (data.collaborators.length > 0 || data.invitations.length > 0);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-2 text-slate-500 hover:text-primary text-xs md:text-sm">
          <Users className="w-4 h-4" />
          צוות טיפולי
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px] w-[95vw] max-h-[85vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-lg md:text-xl font-bold flex items-center gap-2">
            <Users className="text-primary w-5 h-5" />
            צוות טיפולי: {childName}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 pt-4">
          <form onSubmit={handleInvite} className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-100">
            <Label className="text-xs md:text-sm font-bold text-slate-700">הזמנת מטפל שותף (לפי אימייל)</Label>
            <div className="flex gap-2">
              <Input
                type="email"
                placeholder="הזן כתובת אימייל..."
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-10 rounded-xl text-sm bg-white"
                disabled={invite.isPending}
              />
              <Button type="submit" disabled={invite.isPending || !email.trim()} className="rounded-xl h-10 px-4 gap-2 whitespace-nowrap">
                {invite.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <MailPlus className="w-4 h-4" />}
                <span className="hidden sm:inline">שליחת הזמנה</span>
              </Button>
            </div>
          </form>

          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
            </div>
          ) : isError ? (
            <div className="text-center py-6 text-red-500 text-sm font-bold bg-red-50 rounded-2xl border border-red-100">
              שגיאה בטעינת נתוני הצוות. אנא נסו שוב.
            </div>
          ) : !hasContent ? (
            <div className="text-center py-8 text-slate-400 text-sm bg-slate-50 rounded-2xl border border-dashed border-slate-200">
              טרם נוספו מטפלים לצוות של {childName}.
            </div>
          ) : (
            <div className="space-y-6">
              {data.collaborators.length > 0 && (
                <div className="space-y-3">
                  <Label className="text-xs md:text-sm font-bold text-slate-700 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-green-600" />
                    מטפלים שותפים פעילים
                  </Label>
                  <div className="space-y-2">
                    {data.collaborators.map((c) => (
                      <div key={c.id} className="flex items-center justify-between p-3 bg-white rounded-xl border border-slate-200 shadow-sm">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center text-primary shrink-0">
                            <ShieldCheck className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="text-sm font-bold text-slate-900">{c.profiles?.full_name || 'משתמש לא ידוע'}</p>
                            <p className="text-[10px] md:text-xs text-slate-500">{c.profiles?.profession || 'מטפל'}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setTransferTarget({
                              id: c.collaborator_id,
                              name: c.profiles?.full_name || "המטפל/ת השותף/ה",
                            })}
                            className="text-slate-500 hover:text-primary hover:bg-primary/5 h-8 gap-1.5"
                            disabled={transfer.isPending}
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                            <span className="text-xs">העברת בעלות</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRevoke(c.collaborator_id)}
                            className="text-slate-400 hover:text-red-600 hover:bg-red-50 h-8 gap-1.5 transition-colors"
                            disabled={revoke.isPending}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span className="text-xs">הסרת גישה</span>
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {data.invitations.length > 0 && (
                <div className="space-y-3">
                  <Label className="text-xs md:text-sm font-bold text-slate-700">היסטוריית הזמנות</Label>
                  <div className="space-y-2">
                    {data.invitations.map((inv) => {
                      const conf = statusConfig[inv.status] || statusConfig.pending;
                      const isPendingOrExpired = inv.status === 'pending' || inv.status === 'expired';

                      return (
                        <div key={inv.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-3 bg-white rounded-xl border border-slate-200 shadow-sm gap-3 sm:gap-2">
                          <div className="flex flex-col gap-1">
                            <p className="text-sm font-medium text-slate-800 break-all">{inv.recipient_email}</p>
                            <div className="flex items-center gap-2">
                              <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${conf.colorClass}`}>
                                {conf.label}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 self-end sm:self-auto">
                            {isPendingOrExpired && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleResend(inv.id)}
                                className="h-7 text-[10px] md:text-xs gap-1"
                                disabled={resend.isPending}
                              >
                                <RefreshCw className="w-3 h-3" />
                                שליחה חוזרת
                              </Button>
                            )}
                            {inv.status === 'pending' && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleCancel(inv.id)}
                                className="h-7 text-[10px] md:text-xs gap-1 text-slate-500 hover:text-red-600"
                                disabled={cancel.isPending}
                              >
                                <XCircle className="w-3 h-3" />
                                ביטול
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
      <AlertDialog open={Boolean(transferTarget)} onOpenChange={(next) => {
        if (!next && !transfer.isPending) setTransferTarget(null);
      }}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>העברת בעלות בתיק</AlertDialogTitle>
            <AlertDialogDescription>
              הבעלות על התיק של {childName} תועבר אל {transferTarget?.name}.
              לאחר ההעברה עדיין תהיה לך גישה כמטפל/ת שותף/ה, אבל ניהול הצוות
              והפעולות המוגנות יעברו לבעל/ת התיק החדש/ה.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={transfer.isPending}>ביטול</AlertDialogCancel>
            <AlertDialogAction onClick={handleTransfer} disabled={transfer.isPending}>
              {transfer.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              אישור העברת בעלות
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
};

export default CollaboratorsDialog;
