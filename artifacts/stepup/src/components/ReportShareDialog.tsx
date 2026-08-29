import React, { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Mail, Loader2, RotateCw, X, Ban } from "lucide-react";
import { useReportShareMutations, useReportShares } from "@/hooks/use-report-shares";
import { showError, showSuccess } from "@/utils/toast";

const labels: Record<string, string> = { pending: "ממתינה", accepted: "אושרה", declined: "נדחתה", cancelled: "בוטלה", revoked: "הוסרה", expired: "פגה" };
export function ReportShareDialog({
  reportId,
  reportTitle,
  trigger,
  shareLabel = "שיתוף דוח",
  readOnlyDescription = "הגישה למסמך המשותף היא לצפייה בלבד.",
}: {
  reportId: string;
  reportTitle: string;
  trigger?: React.ReactNode;
  shareLabel?: string;
  readOnlyDescription?: string;
}) {
  const [open, setOpen] = useState(false); const [email, setEmail] = useState("");
  const { data: shares = [], isLoading } = useReportShares(reportId, open);
  const { invite, resend, cancel, revoke } = useReportShareMutations(reportId);
  const busy = invite.isPending || resend.isPending || cancel.isPending || revoke.isPending;
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!email.trim()) return;
    invite.mutate(email.trim(), { onSuccess: () => { setEmail(""); showSuccess("ההזמנה נשלחה"); }, onError: (e: Error) => showError(e.message) });
  };
  const action = (mutation: typeof resend, id: string, success: string) => mutation.mutate(id, { onSuccess: () => showSuccess(success), onError: (e: Error) => showError(e.message) });
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild>{trigger || <Button variant="outline" size="sm">שיתוף</Button>}</DialogTrigger>
     <DialogContent dir="rtl" className="sm:max-w-lg">
       <DialogHeader><DialogTitle>{shareLabel}</DialogTitle><DialogDescription className="text-right">הזמינו מטפל/ת באמצעות כתובת אימייל בלבד לשיתוף “{reportTitle}” לצפייה בלבד.</DialogDescription></DialogHeader>
      <form onSubmit={submit} className="flex gap-2">
        <Input type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" required aria-label="כתובת אימייל" />
        <Button type="submit" disabled={busy}>{invite.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}הזמנה</Button>
      </form>
       <p className="text-xs text-amber-700 bg-amber-50 rounded-lg p-3">{readOnlyDescription} ייתכן שההזמנה תגיע לתיקיית ספאם או קידומי מכירות. כדאי לעדכן את הנמען/ת.</p>
      <div className="space-y-2 max-h-60 overflow-y-auto">
        {isLoading ? <div className="text-sm text-slate-500">טוען הזמנות…</div> : shares.length === 0 ? <div className="text-sm text-slate-500">טרם נשלחו הזמנות לדוח זה.</div> : shares.map((share) => <div key={share.id} className="border rounded-xl p-3 flex items-center gap-2">
          <div className="min-w-0 flex-1"><p dir="ltr" className="text-sm truncate">{share.recipient_email}</p><Badge variant="outline" className="text-[10px]">{labels[share.status] || share.status}</Badge></div>
          {share.status === "pending" && <><Button aria-label="שליחה מחדש" title="שליחה מחדש" size="icon" variant="ghost" disabled={busy} onClick={() => action(resend, share.id, "ההזמנה נשלחה מחדש")}><RotateCw className="w-4 h-4" /></Button><Button aria-label="ביטול הזמנה" title="ביטול הזמנה" size="icon" variant="ghost" disabled={busy} onClick={() => action(cancel, share.id, "ההזמנה בוטלה")}><X className="w-4 h-4" /></Button></>}
          {share.status === "accepted" && <Button aria-label="הסרת גישה" title="הסרת גישה" size="icon" variant="ghost" disabled={busy} onClick={() => action(revoke, share.id, "הגישה הוסרה")}><Ban className="w-4 h-4 text-red-500" /></Button>}
        </div>)}
      </div>
    </DialogContent>
  </Dialog>;
}