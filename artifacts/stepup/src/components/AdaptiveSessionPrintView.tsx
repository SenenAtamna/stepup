import React, { useEffect, useMemo } from "react";
import { ArrowRight, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function AdaptiveSessionPrintView({
  documentHtml,
  onBack,
}: {
  documentHtml: string;
  onBack: () => void;
}) {
  const parsedDocument = useMemo(() => {
    const parsed = new DOMParser().parseFromString(documentHtml, "text/html");
    const printDocument = parsed.getElementById("stepup-print-document");
    const layout = printDocument?.querySelector(".adaptive-print-layout");
    const toolbar = printDocument?.querySelector(".adaptive-print-controls");
    toolbar?.remove();
    const printStyles = [...parsed.head.querySelectorAll("style")]
      .find((style) => style.textContent?.includes(".adaptive-print-page"))?.textContent ?? "";
    return {
      content: layout?.innerHTML ?? "",
      styles: printStyles,
    };
  }, [documentHtml]);

  useEffect(() => {
    if (!parsedDocument.styles) return;
    const style = document.createElement("style");
    style.dataset.adaptiveSessionPrintStyle = "true";
    style.textContent = parsedDocument.styles;
    document.head.appendChild(style);
    return () => style.remove();
  }, [parsedDocument.styles]);

  return (
    <div
      className="adaptive-session-print-view min-h-dvh w-full max-w-full overflow-x-hidden bg-slate-50"
      dir="rtl"
      data-testid="adaptive-session-print-view"
    >
      <nav
        className="adaptive-print-controls sticky top-0 z-[100] flex w-full flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 pb-3 shadow-sm backdrop-blur print:hidden sm:px-5"
        style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.5rem)" }}
        aria-label="פעולות מסמך"
      >
        <Button
          type="button"
          variant="outline"
          className="min-h-11 min-w-24 gap-2"
          onClick={onBack}
          data-testid="button-back-adaptive-print"
        >
          <ArrowRight className="h-4 w-4" />
          חזרה
        </Button>
        <Button
          type="button"
          className="min-h-11 min-w-28 gap-2"
          onClick={() => window.print()}
          data-testid="button-print-adaptive-print-view"
        >
          <Printer className="h-4 w-4" />
          הדפסה
        </Button>
      </nav>
      <main className="adaptive-print-layout mx-auto w-full max-w-full min-w-0 px-3 py-4 sm:px-5" dir="rtl">
        <div
          id="stepup-print-document"
          className="mx-auto w-full max-w-full min-w-0"
          dir="rtl"
          data-testid="adaptive-session-print-document"
          dangerouslySetInnerHTML={{ __html: parsedDocument.content }}
        />
      </main>
    </div>
  );
}
