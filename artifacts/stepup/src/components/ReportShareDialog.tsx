import React, { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Mail, Loader2, RotateCw, X, Ban, History, ShieldCheck } from "lucide-react";
import {
  useLegacyChildShares,
  useReportShareMutations,
  useReportShares,
  useTransitionLegacyChildShare,
} from "@/hooks/use-report-shares";
import { formatAppDate } from "@/lib/utils";
import { showError, showSuccess } from "@/utils/toast";
import { InstantShareCodeManager } from "@/components/InstantShareCodeManager";

const labels: Record<string, string> = { pending: "ממתינה", accepted: "אושרה", declined: "נדחתה", cancelled: "בוטלה", revoked: "הוסרה", expired: "פגה" };
export function ReportShareDialog({
  childId,
  reportId,
  trigger,
  shareLabel = "שיתוף דוח",
  readOnlyDescription = "הגישה למסמך המשותף היא לצפייה בלבד.",
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
}: {
  childId?: string;
  reportId: string;
  reportTitle: string;
  trigger?: React.ReactNode;
  shareLabel?: string;
  readOnlyDescription?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (nextOpen: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
  };
  const [email, setEmail] = useState("");
  const [selectedLegacyReports, setSelectedLegacyReports] = useState<Record<string, string>>({});
  const { data: shares = [], isLoading } = useReportShares(reportId, open);
  const legacy = useLegacyChildShares(childId, open);
  const { invite, resend, cancel, revoke } = useReportShareMutations(reportId);
  const transition = useTransitionLegacyChildShare(childId, reportId);
  const busy = invite.isPending || resend.isPending || cancel.isPending || revoke.isPending || transition.isPending;
  const activeReports = useMemo(() => legacy.data?.activeReports || [], [legacy.data?.activeReports]);

  useEffect(() => {
    if (!legacy.data) return;
    setSelectedLegacyReports((current) => {
      const next = { ...current };
      for (const share of legacy.data.legacyShares) {
        if (!next[share.id] && !share.transitionedShare) {
          next[share.id] = activeReports.some((report) => report.id === reportId)
            ? reportId
            : activeReports[0]?.id || "";
        }
      }
      return next;
    });
  }, [legacy.data, activeReports, reportId]);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!email.trim()) return;
    invite.mutate(email.trim(), { onSuccess: () => { setEmail(""); showSuccess("ההזמנה נשלחה"); }, onError: (e: Error) => showError(e.message) });
  };
  const action = (mutation: typeof resend, id: string, success: string) => mutation.mutate(id, { onSuccess: () => showSuccess(success), onError: (e: Error) => showError(e.message) });
  return <Dialog open={open} onOpenChange={setOpen}>
    {!hideTrigger && <DialogTrigger asChild>{trigger || <Button variant="outline" size="sm">שיתוף</Button>}</DialogTrigger>}
     <DialogContent dir="rtl" className="sm:max-w-lg">
       <DialogHeader><DialogTitle>{shareLabel}</DialogTitle><DialogDescription className="text-right">אפשר ליצור קוד מיידי לצפייה בלבד במסמך הזה. הזמנות אימייל קיימות נשארות זמינות למי שעדיין משתמש בהן.</DialogDescription></DialogHeader>
      {childId && <InstantShareCodeManager scopeType="report_view" resourceId={reportId} childId={childId} />}
      <details className="rounded-lg border px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium">אפשרות קיימת: הזמנה במייל</summary>
        <form onSubmit={submit} className="mt-3 flex gap-2">
          <Input type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" required aria-label="כתובת אימייל" />
          <Button type="submit" disabled={busy}>{invite.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}הזמנה</Button>
        </form>
        <p className="mt-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-700">{readOnlyDescription} ההזמנה נשלחת רק דרך המייל, בנפרד מהקוד המיידי.</p>
      </details>
       <div className="space-y-2 max-h-60 overflow-y-auto">
        {isLoading ? <div className="text-sm text-slate-500">טוען הזמנות…</div> : shares.length === 0 ? <div className="text-sm text-slate-500">טרם נשלחו הזמנות לדוח זה.</div> : shares.map((share) => <div key={share.id} className="border rounded-xl p-3 flex items-center gap-2">
           <div className="min-w-0 flex-1"><p dir={share.recipient_email ? "ltr" : "rtl"} className="text-sm truncate">{share.recipient_email || share.recipient?.full_name || "משתמש/ת לפי קוד"}</p><div className="flex items-center gap-2"><Badge variant="outline" className="text-[10px]">{share.share_source === "instant_code" ? `קוד · ${labels[share.status] || share.status}` : labels[share.status] || share.status}</Badge>{share.accepted_at && <span className="text-[10px] text-slate-400">אושרה {formatAppDate(share.accepted_at)}</span>}</div></div>
          {share.status === "pending" && <><Button aria-label="שליחה מחדש" title="שליחה מחדש" size="icon" variant="ghost" disabled={busy} onClick={() => action(resend, share.id, "ההזמנה נשלחה מחדש")}><RotateCw className="w-4 h-4" /></Button><Button aria-label="ביטול הזמנה" title="ביטול הזמנה" size="icon" variant="ghost" disabled={busy} onClick={() => action(cancel, share.id, "ההזמנה בוטלה")}><X className="w-4 h-4" /></Button></>}
          {share.status === "accepted" && <Button aria-label="הסרת גישה" title="הסרת גישה" size="icon" variant="ghost" disabled={busy} onClick={() => action(revoke, share.id, "הגישה הוסרה")}><Ban className="w-4 h-4 text-red-500" /></Button>}
        </div>)}
      </div>
       {childId && <section className="border-t pt-4 mt-4 space-y-3" aria-label="מעבר משיתוף היסטורי">
         <div className="flex items-start gap-2">
           <History className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
           <div>
             <h3 className="text-sm font-semibold">שיתופים היסטוריים</h3>
             <p className="text-xs text-slate-500 mt-1">שיתוף התיק הישן לא הוחזר. אפשר לבחור לכל נמען תל״א פעילה חדשה ולשלוח הזמנה נפרדת לצפייה בלבד.</p>
           </div>
         </div>
         {legacy.isLoading ? <div className="text-xs text-slate-500">טוען שיתופים היסטוריים…</div> :
           legacy.data?.legacyShares.length === 0 ? <div className="text-xs text-slate-500">אין שיתופים היסטוריים שאושרו.</div> :
           legacy.data?.legacyShares.map((oldShare) => {
             const linked = oldShare.transitionedShare;
             const selectedReportId = selectedLegacyReports[oldShare.id] || "";
             const selectedReport = activeReports.find((report) => report.id === selectedReportId);
             const linkedReport = activeReports.find((report) => report.id === oldShare.transitioned_to_report_id);
             return <div key={oldShare.id} className="rounded-xl border bg-amber-50/50 p-3 space-y-2">
               <div className="flex items-start gap-2">
                 <div className="min-w-0 flex-1">
                   <p dir="ltr" className="text-sm font-medium truncate">{oldShare.recipient_email}</p>
                   <p className="text-[10px] text-slate-500">שיתוף היסטורי אושר {oldShare.accepted_at ? formatAppDate(oldShare.accepted_at) : ""}</p>
                 </div>
                 {linked && <Badge variant="outline" className={linked.status === "revoked" ? "text-[10px] text-red-600 border-red-200" : "text-[10px] text-emerald-700 border-emerald-200"}>
                   {linked.status === "revoked" ? "הגישה החדשה הוסרה" : `הועבר לצפייה · ${labels[linked.status] || linked.status}`}
                 </Badge>}
               </div>
               {linked ? <p className="text-[10px] text-slate-500 flex items-center gap-1"><ShieldCheck className="w-3 h-3" />הגישה הישנה לא שוחזרה. {linkedReport ? `התל״א שנבחרה: ${linkedReport.title}. ` : ""}השיתוף החדש מנוהל ברשימת המסמך{linked.revoked_at ? ` · הוסר ${formatAppDate(linked.revoked_at)}` : ""}.</p> :
                 activeReports.length === 0 ? <p className="text-xs text-amber-800">אין כרגע תל״א פעילה לבחירה.</p> :
                 <div className="flex items-center gap-2">
                   <select
                     aria-label={`בחירת תל״א עבור ${oldShare.recipient_email}`}
                     value={selectedReportId}
                     onChange={(event) => setSelectedLegacyReports((current) => ({ ...current, [oldShare.id]: event.target.value }))}
                     className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs"
                     disabled={busy}
                   >
                     {activeReports.map((report) => <option key={report.id} value={report.id}>{report.title}</option>)}
                   </select>
                   <Button
                     size="sm"
                     variant="outline"
                     disabled={busy || !selectedReport}
                     onClick={() => transition.mutate({ invitationId: oldShare.id, selectedReportId }, { onSuccess: (result) => showSuccess(result?.invitationSent === false ? "השיתוף כבר קיים ונקשר לשיתוף ההיסטורי" : "הזמנה חדשה לצפייה בתל״א נשלחה"), onError: (e: Error) => showError(e.message) })}
                   >
                     {transition.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                     העברה לצפייה
                   </Button>
                 </div>}
               {selectedReport && !linked && <p className="text-[10px] text-slate-500">תיבחר: {selectedReport.title} · ללא גישה לילד, למפגשים או לעריכה.</p>}
             </div>;
           })}
       </section>}
    </DialogContent>
  </Dialog>;
}