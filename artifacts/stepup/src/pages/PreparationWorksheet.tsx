import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowRight, CalendarDays, CheckCircle2, FileText, Heart, Loader2, PenLine, Printer, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useChild } from "@/hooks/use-children";
import { getSessionPreparationWorksheet } from "@/lib/session-preparations";
import { generatePDF } from "@/utils/pdf";
import { buildExportFilename } from "@/lib/export-filename";
import { useQuery } from "@tanstack/react-query";
import { VisualWorksheetCanvas } from "@/components/VisualWorksheetCanvas";
import { isVisualWorksheetData } from "@/lib/visual-worksheets";
import { ClinicalWorkDisclaimer } from "@/components/ClinicalWorkDisclaimer";
import {
  buildStandalonePrintHtml,
  createPrintablePdfFile,
  isIosPwaStandalone,
  shareOrDownloadPrintablePdf,
} from "@/lib/adaptive-session-print";

export default function PreparationWorksheet() {
  const { id, preparationId } = useParams();
  const navigate = useNavigate();
  const printCardRef = useRef<HTMLDivElement>(null);
  const [printStatus, setPrintStatus] = useState("");
  useEffect(() => {
    document.body.classList.add("worksheet-print-active");
    return () => document.body.classList.remove("worksheet-print-active");
  }, []);
  const { data: child } = useChild(id);
  const { data: preparation, isLoading, error } = useQuery({
    queryKey: ["session-preparation-worksheet", id, preparationId],
    queryFn: () => getSessionPreparationWorksheet(preparationId!),
    enabled: Boolean(id && preparationId),
    refetchOnMount: "always",
  });
  const worksheet = preparation?.worksheet || {};
  const prompts = (worksheet.prompts || []).filter((prompt): prompt is string => Boolean(prompt?.trim()));
  const visualWorksheet = isVisualWorksheetData(worksheet.visual) ? worksheet.visual : null;
  const wrongChild = Boolean(preparation && id && preparation.child_id !== id);
  const print = async () => {
    if (isIosPwaStandalone()) {
      const cardHtml = printCardRef.current?.outerHTML;
      if (!cardHtml) {
        setPrintStatus("לא ניתן להכין את הקובץ להדפסה. אפשר לנסות שוב.");
        return;
      }
      const stylesheets = [...document.head.querySelectorAll('link[rel="stylesheet"], style')]
        .map((style) => style instanceof HTMLLinkElement
          ? `<link rel="stylesheet" href="${style.href}">`
          : style.outerHTML);
      const html = buildStandalonePrintHtml({
        title: "דף עבודה למפגש",
        contentHtml: cardHtml,
        stylesheets,
      });
      try {
        const file = await createPrintablePdfFile({
          html,
          filename: "stepup-worksheet-print.pdf",
        });
        const result = await shareOrDownloadPrintablePdf({
          file,
          title: "דף עבודה להדפסה",
        });
        setPrintStatus(
          result === "shared"
            ? "נפתח תפריט השיתוף. בחרו ״הדפסה״."
            : result === "downloaded"
              ? "קובץ PDF נשמר במכשיר. פתחו אותו ובחרו שתף > הדפסה."
              : "השיתוף בוטל. אפשר ללחוץ שוב כדי ליצור ולשתף את הקובץ.",
        );
      } catch {
        setPrintStatus("לא ניתן ליצור את קובץ ה־PDF כרגע. אפשר לנסות שוב.");
      }
      return;
    }

    const previousTitle = document.title;
    document.title = buildExportFilename("דף עבודה למפגש", child?.name, "pdf");
    try {
      window.print();
    } finally {
      document.title = previousTitle;
    }
  };
  const backToChildCase = () => navigate(id ? `/child/${encodeURIComponent(id)}` : "/children");
  const exportWorksheet = () => generatePDF(
    "session_preparation_worksheet",
    {
      title: worksheet.title || "דף פעילות למפגש",
      childName: child?.name || "מטופל/ת",
      childMessage: worksheet.child_message || "",
      instructions: worksheet.instructions || "",
      prompts: worksheet.prompts || [],
      visual: visualWorksheet,
    },
    "דף עבודה למפגש",
    child?.name,
  );
  const renderActionBar = (dateLabel: string, worksheetReady: boolean) => (
    <div
      className="worksheet-mobile-actions no-print sticky top-0 z-50 mx-auto mb-4 flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-100/95 px-1 pb-3 backdrop-blur print:hidden"
      style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.5rem)" }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 text-sm text-slate-500">
        <CalendarDays className="h-4 w-4 shrink-0 text-primary" />
        <span className="truncate">{dateLabel || "דף עבודה לילד/ה"}</span>
      </div>
      <div className="flex w-full flex-wrap gap-2 sm:w-auto">
        <Button variant="outline" className="min-h-11 min-w-24 flex-1 gap-2 sm:flex-none" onClick={backToChildCase} data-testid="button-back-worksheet">
          <ArrowRight className="h-4 w-4" /> חזרה
        </Button>
        <Button variant="outline" className="min-h-11 min-w-24 flex-1 gap-2 sm:flex-none" onClick={exportWorksheet} disabled={!worksheetReady}>
          <FileText className="h-4 w-4" /> ייצוא
        </Button>
        <Button className="min-h-11 min-w-28 flex-1 gap-2 sm:flex-none" onClick={print} disabled={!worksheetReady} data-testid="button-print-worksheet">
          <Printer className="h-4 w-4" /> הדפסה
        </Button>
      </div>
      {printStatus && <p className="w-full text-sm text-slate-700" role="status">{printStatus}</p>}
    </div>
  );

  if (isLoading) {
    return (
      <div className="worksheet-print-route box-border min-h-screen w-full max-w-full overflow-x-hidden bg-slate-100 px-3 pb-4 print:bg-white print:p-0" dir="rtl">
        {renderActionBar("", false)}
        <div className="p-10 text-center text-slate-400" role="status"><Loader2 className="mx-auto animate-spin" /> טוען דף עבודה…</div>
      </div>
    );
  }
  if (error || !preparation || wrongChild) {
    return (
      <div className="worksheet-print-route box-border min-h-screen w-full max-w-full overflow-x-hidden bg-slate-100 px-3 pb-4 print:bg-white print:p-0" dir="rtl">
        {renderActionBar("", false)}
        <div className="p-10 text-center text-red-600" role="alert">לא ניתן לטעון את דף העבודה כרגע.</div>
      </div>
    );
  }

  return (
     <div className="worksheet-print-route box-border min-h-screen w-full max-w-full overflow-x-hidden bg-slate-100 px-3 pb-4 md:px-8 md:pb-8 print:min-h-0 print:overflow-visible print:bg-white print:p-0" dir="rtl">
       {renderActionBar(`דף עבודה לילד/ה · ${new Date(`${preparation.session_date}T12:00:00`).toLocaleDateString("he-IL")}`, true)}
        <Card ref={printCardRef} className="worksheet-print-card mx-auto w-full min-w-0 max-w-4xl overflow-hidden border-0 shadow-xl print:max-w-none print:overflow-visible print:shadow-none">
         <CardContent className="p-0">
            <header className="relative overflow-hidden bg-gradient-to-br from-primary to-blue-700 px-7 py-8 text-white print:border-b-2 print:border-slate-400 print:bg-white print:px-0 print:py-3 print:text-slate-900 md:px-14">
              <div className="absolute -left-8 -top-10 h-32 w-32 rounded-full bg-white/10 print:hidden" />
              <div className="absolute -bottom-16 right-8 h-40 w-40 rounded-full bg-white/10 print:hidden" />
             <div className="relative flex items-start justify-between gap-5">
               <div className="space-y-3">
                 <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
                   <Sparkles className="w-3.5 h-3.5" /> פעילות אישית
                 </div>
                 <h1 className="text-2xl font-black leading-tight md:text-4xl">{worksheet.title || "דף פעילות למפגש"}</h1>
                    <p className="text-sm text-white/80 print:text-slate-600">{child?.name ? `עבור ${child.name}` : "פעילות למפגש"}</p>
               </div>
               <Heart className="mt-2 h-9 w-9 shrink-0 text-white/70" />
             </div>
          </header>
            <div className="space-y-7 p-6 md:p-12 print:space-y-4 print:p-0">
           {worksheet.child_message && (
             <div className="flex items-start gap-3 rounded-2xl border border-sky-100 bg-sky-50 p-4 text-sky-950">
               <MessageIcon />
               <p className="text-base font-semibold leading-relaxed">{worksheet.child_message}</p>
             </div>
           )}
            {worksheet.instructions && !visualWorksheet && (
              <div className="rounded-2xl border border-amber-100 bg-amber-50 p-5 text-slate-700 print:border-slate-300 print:bg-white print:p-3">
               <p className="mb-2 text-xs font-bold text-amber-800">איך עובדים?</p>
               <p className="whitespace-pre-wrap leading-relaxed">{worksheet.instructions}</p>
             </div>
           )}
            {visualWorksheet && (
              <VisualWorksheetCanvas
                visual={visualWorksheet}
                title={worksheet.title || "דף פעילות למפגש"}
                instructions={worksheet.instructions || undefined}
              />
            )}
           <div className="space-y-4">
             {prompts.map((prompt, index) => (
               <div key={`${prompt}-${index}`} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:break-inside-avoid">
                 <div className="flex items-start gap-3">
                   <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-black text-primary">{index + 1}</span>
                   <p className="pt-1 font-bold leading-relaxed text-slate-800">{prompt}</p>
                 </div>
                 <div className="mt-6 space-y-4 pr-11">
                   <div className="border-b border-dashed border-slate-300" />
                   <div className="border-b border-dashed border-slate-300" />
                 </div>
              </div>
            ))}
          </div>
            {!worksheet.instructions && !prompts.length && !visualWorksheet && (
             <div className="rounded-2xl border-2 border-dashed border-slate-200 p-12 text-center text-slate-400">
               <PenLine className="mx-auto mb-3 h-8 w-8 opacity-40" />
               <p>אין עדיין תוכן לילד/ה בדף העבודה.</p>
             </div>
          )}
           {!visualWorksheet && <ClinicalWorkDisclaimer />}
            <footer className="flex items-center justify-center gap-2 border-t pt-5 text-center text-xs text-slate-400 print:pt-2">
             <CheckCircle2 className="h-4 w-4 text-emerald-500" />
             כל ניסיון הוא התקדמות — אפשר להתאים את הפעילות יחד
           </footer>
           </div>
        </CardContent>
      </Card>
    </div>
  );
}

function MessageIcon() {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-sky-500 shadow-sm">
      <Heart className="h-4 w-4" />
    </span>
  );
}
