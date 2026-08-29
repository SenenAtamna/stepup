import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/components/AuthProvider";
import { showError, showSuccess } from "@/utils/toast";
import { FileText, Loader2, XCircle, ArrowRight, ShieldCheck } from "lucide-react";
import { useAcceptReportShare, useDeclineReportShare, usePreviewReportShare } from "@/hooks/use-report-shares";
import PageLoader from "@/components/PageLoader";

export default function ReportShare() {
  const navigate = useNavigate(); const [params] = useSearchParams(); const { user, loading: authLoading } = useAuth();
  const [token, setToken] = useState<string | null>(null); const [initializing, setInitializing] = useState(true);
  useEffect(() => {
    const value = params.get("token");
    if (value) { sessionStorage.setItem("report_share_token", value); setToken(value); navigate("/report-share", { replace: true }); }
    else { setToken(sessionStorage.getItem("report_share_token")); setInitializing(false); }
  }, [params, navigate]);
  useEffect(() => { if (!initializing && !authLoading && !user) navigate("/auth?returnTo=/report-share"); }, [initializing, authLoading, user, navigate]);
  const previewQuery = usePreviewReportShare(user && token ? token : null);
  const accept = useAcceptReportShare(); const decline = useDeclineReportShare();
  if (initializing || authLoading || previewQuery.isLoading) return <PageLoader />;
  const unavailable = !token || previewQuery.isError;
  if (unavailable) return <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4" dir="rtl"><Card className="max-w-md w-full shadow-lg"><CardContent className="p-8 text-center space-y-4"><XCircle className="w-10 h-10 mx-auto text-red-500" /><h1 className="text-xl font-bold">ההזמנה אינה זמינה</h1><p className="text-sm text-slate-500">{!token ? "לא נמצא קישור הזמנה תקין." : (previewQuery.error as Error)?.message || "ייתכן שהקישור פג תוקף או שהאימייל אינו תואם."}</p><Button className="w-full" onClick={() => navigate("/dashboard")}><ArrowRight className="w-4 h-4 ml-2" />חזרה לראשי</Button></CardContent></Card></div>;
  const preview = previewQuery.data;
  const onAccept = () => accept.mutate(token!, { onSuccess: (result) => { sessionStorage.removeItem("report_share_token"); showSuccess(result.alreadyAccepted ? "ההזמנה כבר אושרה" : "הדוח נוסף לפריטים ששיתפו איתך"); navigate(`/shared-with-me/${result.shareId}`); }, onError: (e: Error) => showError(e.message) });
  const onDecline = () => decline.mutate(token!, { onSuccess: () => { sessionStorage.removeItem("report_share_token"); showSuccess("ההזמנה נדחתה"); navigate("/dashboard"); }, onError: (e: Error) => showError(e.message) });
  return <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 font-sans" dir="rtl"><Card className="max-w-md w-full border-none shadow-xl overflow-hidden rounded-3xl"><div className="h-3 bg-primary" /><CardContent className="p-8 pt-10 flex flex-col items-center text-center space-y-6"><div className="w-20 h-20 bg-primary/10 text-primary rounded-full flex items-center justify-center"><FileText className="w-10 h-10" /></div><div className="space-y-2"><h1 className="text-2xl font-bold">הוזמנת לצפות במסמך</h1><p className="text-sm text-slate-500 leading-relaxed">הוזמנת על ידי <strong>{preview?.inviter?.full_name || "מטפל/ת"}</strong> לצפות בדוח <strong className="text-primary">{preview?.report?.title || "מקצועי"}</strong>{preview?.child?.name ? <> עבור {preview.child.name}</> : null}.</p></div><div className="w-full bg-slate-50 rounded-2xl p-4 flex text-right gap-3"><ShieldCheck className="w-5 h-5 text-green-600 shrink-0" /><p className="text-xs text-slate-500">הגישה היא לצפייה בלבד במסמך הזה. לא ניתן לערוך את התל״א, את תיק המטופל, מפגשים, מטרות או מסמכים אחרים.</p></div><div className="w-full space-y-3"><Button className="w-full h-12" disabled={accept.isPending || decline.isPending} onClick={onAccept}>{accept.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : <ShieldCheck className="w-5 h-5" />}קבלת הזמנה</Button><Button variant="ghost" className="w-full" disabled={accept.isPending || decline.isPending} onClick={onDecline}>{decline.isPending && <Loader2 className="w-4 h-4 animate-spin" />}דחייה</Button></div></CardContent></Card></div>;
}