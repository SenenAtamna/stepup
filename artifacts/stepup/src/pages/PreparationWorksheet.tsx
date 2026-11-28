import React from "react";
import { useParams } from "react-router-dom";
import { CalendarDays, CheckCircle2, FileText, Heart, Loader2, PenLine, Printer, Sparkles } from "lucide-react";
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

export default function PreparationWorksheet() {
  const { id, preparationId } = useParams();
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
  const print = () => {
    const previousTitle = document.title;
    document.title = buildExportFilename("דף עבודה למפגש", child?.name, "pdf");
    try {
      window.print();
    } finally {
      document.title = previousTitle;
    }
  };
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

  if (isLoading) return <div className="p-10 text-center text-slate-400"><Loader2 className="mx-auto animate-spin" /></div>;
  if (error || !preparation || wrongChild) return <div className="p-10 text-center text-red-600">לא ניתן לטעון את דף העבודה כרגע.</div>;

  return (
     <div className="min-h-screen bg-slate-100 p-4 md:p-8 print:min-h-0 print:bg-white print:p-0" dir="rtl">
       <div className="no-print mx-auto mb-4 flex max-w-4xl justify-between items-center gap-3">
         <div className="text-sm text-slate-500 flex items-center gap-2">
           <CalendarDays className="w-4 h-4 text-primary" />
           דף עבודה לילד/ה · {new Date(`${preparation.session_date}T12:00:00`).toLocaleDateString("he-IL")}
         </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportWorksheet}><FileText className="w-4 h-4 ml-2" /> ייצוא</Button>
          <Button onClick={print}><Printer className="w-4 h-4 ml-2" /> הדפסה</Button>
        </div>
      </div>
        <Card className="worksheet-print-card mx-auto max-w-4xl overflow-hidden border-0 shadow-xl print:max-w-none print:overflow-visible print:shadow-none">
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
