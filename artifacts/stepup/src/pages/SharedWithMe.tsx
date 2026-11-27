import React from "react";
import { Link, useParams } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FileText, ArrowRight, UserRound, Loader2, ShieldCheck, Ban } from "lucide-react";
import { useReceivedReportShare, useReceivedReportShares } from "@/hooks/use-report-shares";
import AIReportCard from "@/components/AIReportCard";
import type { AIReport } from "@/hooks/use-ai-reports";

function reportForCard(item: any): AIReport {
  return { ...item.report, child_id: item.child?.id || "", therapist_id: "", is_read: true };
}
export default function SharedWithMe() {
  const { id } = useParams();
  const list = useReceivedReportShares(); const detail = useReceivedReportShare(id);
  if (id) {
    if (detail.isLoading) return <div className="p-12 text-center"><Loader2 className="animate-spin mx-auto" /></div>;
    if (detail.isError || !detail.data) return <div className="text-center py-16"><p>לא ניתן לטעון את הדוח המשותף.</p><Button asChild variant="link"><Link to="/shared-with-me">חזרה לרשימה</Link></Button></div>;
    const item = detail.data;
    if (item.share.status === "revoked") return <div className="max-w-2xl mx-auto space-y-5" dir="rtl"><Button asChild variant="ghost"><Link to="/shared-with-me"><ArrowRight className="w-4 h-4 ml-2" />חזרה לדוחות ששיתפו איתי</Link></Button><Card><CardContent className="p-8 text-center space-y-4"><Ban className="w-10 h-10 mx-auto text-red-500" /><h1 className="text-xl font-bold">הגישה למסמך הוסרה</h1><p className="text-sm text-slate-500">המסמך {item.report.title} שותף איתך בעבר, אך בעל/ת המסמך הסיר/ה את הגישה{item.share.revoked_at ? ` בתאריך ${new Date(item.share.revoked_at).toLocaleDateString("he-IL")}` : ""}.</p><div className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600"><ShieldCheck className="w-4 h-4" />לא ניתן עוד לצפות בתוכן</div></CardContent></Card></div>;
    return <div className="max-w-3xl mx-auto space-y-5" dir="rtl"><Button asChild variant="ghost"><Link to="/shared-with-me"><ArrowRight className="w-4 h-4 ml-2" />חזרה לדוחות ששיתפו איתי</Link></Button><div><h1 className="text-2xl font-bold">{item.report.title}</h1><p className="text-sm text-slate-500">עבור {item.child.name} · שותף על ידי {item.inviter?.full_name || "מטפל/ת"}</p><div className="mt-3 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700"><ShieldCheck className="w-4 h-4" />צפייה בלבד — ללא גישה לתיק המטופל</div></div><AIReportCard report={reportForCard(item)} readOnly defaultExpanded /></div>;
  }
  if (list.isLoading) return <div className="p-12 text-center"><Loader2 className="animate-spin mx-auto" /></div>;
  const items = list.data || [];
  return <div className="max-w-4xl space-y-6" dir="rtl"><div><h1 className="text-2xl font-bold">דוחות ששיתפו איתי</h1><p className="text-sm text-slate-500 mt-1">דוחות ותל״אות שקיבלתם לצפייה בלבד; השיתוף אינו מעניק גישה לתיק הילד.</p></div>{items.length === 0 ? <Card className="border-dashed"><CardContent className="py-14 text-center text-slate-500"><FileText className="w-10 h-10 mx-auto mb-3 text-slate-300" />אין כרגע דוחות משותפים פעילים.</CardContent></Card> : <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{items.map((item) => { const revoked = item.share.status === "revoked"; return <Card key={item.share.id} className={`transition-shadow ${revoked ? "border-slate-200 bg-slate-50" : "hover:shadow-md"}`}><CardContent className="p-5 space-y-3"><FileText className={`w-6 h-6 ${revoked ? "text-slate-400" : "text-primary"}`} /><h2 className="font-bold">{item.report.title}</h2><p className="text-sm text-slate-500 flex gap-1 items-center"><UserRound className="w-4 h-4" />{item.child.name} <span className="text-slate-300">·</span> {item.inviter?.full_name || "מטפל/ת"}</p>{revoked ? <div className="flex items-center gap-1 text-xs text-red-600"><Ban className="w-3.5 h-3.5" />הגישה הוסרה — התוכן אינו זמין</div> : <div className="flex items-center gap-1 text-xs text-emerald-700"><ShieldCheck className="w-3.5 h-3.5" />צפייה בלבד</div>}{revoked ? <Button asChild variant="outline" className="w-full"><Link to={`/shared-with-me/${item.share.id}`}>פרטי ההסרה</Link></Button> : <Button asChild variant="outline" className="w-full"><Link to={`/shared-with-me/${item.share.id}`}>צפייה במסמך</Link></Button>}</CardContent></Card>; })}</div>}</div>;
}