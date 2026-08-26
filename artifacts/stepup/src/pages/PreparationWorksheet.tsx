import React from "react";
import { useParams } from "react-router-dom";
import { FileText, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useChild } from "@/hooks/use-children";
import { getSessionPreparationWorksheet } from "@/lib/session-preparations";
import { generatePDF } from "@/utils/pdf";
import { useQuery } from "@tanstack/react-query";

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
  const wrongChild = Boolean(preparation && id && preparation.child_id !== id);
  const print = () => window.print();
  const exportWorksheet = () => generatePDF(
    "session_preparation_worksheet",
    {
      title: worksheet.title || "דף פעילות למפגש",
      childName: child?.name || "מטופל/ת",
      childMessage: worksheet.child_message || "",
      instructions: worksheet.instructions || "",
      prompts: worksheet.prompts || [],
    },
    `דף-עבודה-${child?.name || "מטופל"}.pdf`,
  );

  if (isLoading) return <div className="p-10 text-center text-slate-400"><Loader2 className="mx-auto animate-spin" /></div>;
  if (error || !preparation || wrongChild) return <div className="p-10 text-center text-red-600">לא ניתן לטעון את דף העבודה כרגע.</div>;

  return (
    <div className="min-h-screen bg-slate-100 p-4 md:p-8" dir="rtl">
      <div className="no-print mx-auto mb-4 flex max-w-3xl justify-between items-center">
        <div className="text-sm text-slate-500">דף עבודה לילד/ה · {preparation.session_date}</div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportWorksheet}><FileText className="w-4 h-4 ml-2" /> ייצוא</Button>
          <Button onClick={print}><Printer className="w-4 h-4 ml-2" /> הדפסה</Button>
        </div>
      </div>
      <Card className="mx-auto max-w-3xl shadow-sm print:shadow-none">
        <CardContent className="p-8 md:p-14 space-y-7">
          <header className="text-center border-b-2 border-primary pb-5">
            <h1 className="text-2xl md:text-3xl font-bold text-primary">{worksheet.title || "דף פעילות למפגש"}</h1>
            <p className="mt-2 text-sm text-slate-500">{child?.name ? `עבור ${child.name}` : "פעילות למפגש"}</p>
          </header>
          {worksheet.child_message && <p className="text-center text-lg text-slate-700">{worksheet.child_message}</p>}
          {worksheet.instructions && <div className="rounded-2xl bg-primary/5 p-5 text-slate-700 whitespace-pre-wrap leading-relaxed">{worksheet.instructions}</div>}
          <div className="space-y-5">
            {(worksheet.prompts || []).map((prompt, index) => (
              <div key={`${prompt}-${index}`} className="rounded-xl border border-slate-200 p-4 min-h-[90px]">
                <p className="font-semibold text-slate-800">{index + 1}. {prompt}</p>
                <div className="mt-5 border-b border-dashed border-slate-300" />
              </div>
            ))}
          </div>
          {!worksheet.instructions && !(worksheet.prompts || []).length && (
            <p className="py-12 text-center text-slate-400">אין עדיין תוכן לילד/ה בדף העבודה.</p>
          )}
          <footer className="border-t pt-4 text-center text-xs text-slate-400">הצעה לפעילות — אפשר להתאים לפי הילד/ה והמפגש</footer>
        </CardContent>
      </Card>
    </div>
  );
}