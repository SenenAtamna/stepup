import React, { useEffect, useState } from "react";
import { AlertCircle, Download, FileText, Loader2, Share2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { DocxPreviewDocument } from "@/lib/docx-preview";
import { sanitizeDocxPreviewHtml } from "@/lib/docx-preview";
import { downloadDocxBlob, getDocxPlatformInfo } from "@/lib/docx-delivery";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

type DocxPreviewDialogProps = {
  document: DocxPreviewDocument | null;
  onClose: () => void;
};

export function DocxPreviewDialog({ document, onClose }: DocxPreviewDialogProps) {
  const [previewHtml, setPreviewHtml] = useState("");
  const [loading, setLoading] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [shareMessage, setShareMessage] = useState("");
  const isIOS = getDocxPlatformInfo().isIOS;

  useEffect(() => {
    if (!document) {
      setPreviewHtml("");
      setPreviewError(false);
      setShareMessage("");
      return;
    }

    let cancelled = false;
    setLoading(true);
    setPreviewHtml("");
    setPreviewError(false);
    setShareMessage("");
    void (async () => {
      try {
        const { default: mammoth } = await import("mammoth");
        const result = await mammoth.convertToHtml(
          { arrayBuffer: await document.blob.arrayBuffer() },
          { externalFileAccess: false },
        );
        if (!cancelled) setPreviewHtml(sanitizeDocxPreviewHtml(result.value));
      } catch {
        if (!cancelled) setPreviewError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [document]);

  const download = () => {
    if (!document) return;
    if (isIOS) return;
    downloadDocxBlob(document.blob, document.fileName);
  };

  const share = async () => {
    if (!document) return;
    setShareMessage("");
    try {
      const file = new File([document.blob], document.fileName, { type: DOCX_MIME });
      const shareData: ShareData = { files: [file], title: document.fileName };
      if (
        typeof navigator.share !== "function"
        || typeof navigator.canShare !== "function"
        || !navigator.canShare({ files: [file] })
      ) {
        setShareMessage(isIOS
          ? "השיתוף בקבצים אינו נתמך בגרסה הזו. נסו לפתוח את StepUp ב-Safari עדכני."
          : "השיתוף בקבצים אינו נתמך במכשיר הזה. אפשר להוריד את קובץ Word.");
        return;
      }
      await navigator.share(shareData);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setShareMessage(isIOS
        ? "לא ניתן לפתוח את אפשרויות השיתוף. נסו לפתוח את StepUp ב-Safari עדכני."
        : "לא ניתן לפתוח את אפשרויות השיתוף. אפשר להוריד את קובץ Word.");
    }
  };

  return (
    <Dialog open={Boolean(document)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92dvh] max-w-5xl overflow-hidden p-0 [&>button]:hidden" dir="rtl">
        {document && (
          <div className="flex max-h-[92dvh] flex-col">
            <DialogHeader className="shrink-0 border-b px-4 py-4 text-right sm:px-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-5 w-5 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <DialogTitle className="text-right">{document.title}</DialogTitle>
                    <DialogDescription className="mt-1 break-all text-right">{document.fileName}</DialogDescription>
                  </div>
                </div>
                <DialogClose asChild>
                  <Button type="button" variant="ghost" size="icon" aria-label="סגירה" className="h-11 w-11 min-h-[44px] min-w-[44px] shrink-0">
                    <X className="h-4 w-4" />
                  </Button>
                </DialogClose>
              </div>
            </DialogHeader>

            <div className="min-h-0 flex-1 overflow-y-auto bg-slate-100 p-3 sm:p-6">
              <article
                className="mx-auto min-h-64 max-w-3xl rounded-lg border bg-white p-5 text-right leading-8 shadow-sm sm:p-10 [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:text-xl [&_h2]:font-bold [&_h3]:text-lg [&_h3]:font-bold [&_ol]:pr-6 [&_p]:my-3 [&_table]:w-full [&_td]:border [&_td]:p-2 [&_th]:border [&_th]:p-2 [&_ul]:pr-6"
                dir="rtl"
                data-testid="docx-preview-content"
              >
                {loading ? (
                  <div className="flex min-h-56 flex-col items-center justify-center gap-3 text-slate-500">
                    <Loader2 className="h-8 w-8 animate-spin" />
                    <p>מכינים תצוגה מקדימה…</p>
                  </div>
                ) : previewError ? (
                  <div className="flex min-h-56 flex-col items-center justify-center gap-3 text-center text-slate-600">
                    <AlertCircle className="h-8 w-8 text-amber-600" />
                    <p>לא ניתן להציג תצוגה מקדימה. אפשר עדיין לשתף או להוריד את קובץ Word.</p>
                  </div>
                ) : (
                  <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
                )}
              </article>
            </div>

            <footer className="shrink-0 space-y-2 border-t bg-white px-4 py-3 sm:px-6">
              {shareMessage && <p role="status" className="text-sm text-amber-700">{shareMessage}</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button type="button" variant="outline" onClick={onClose}>
                    סגירה
                  </Button>
                  {document.onEditGoals && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        onClose();
                        document.onEditGoals?.();
                      }}
                      data-testid="button-docx-close-edit-goals"
                    >
                      סגירה ועריכת מטרות
                    </Button>
                  )}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button type="button" variant="outline" className="gap-2" onClick={() => void share()} data-testid="button-docx-share">
                    <Share2 className="h-4 w-4" />
                    שיתוף / שמירה בקבצים
                  </Button>
                  {!isIOS && (
                    <Button type="button" className="gap-2" onClick={download} data-testid="button-docx-download">
                      <Download className="h-4 w-4" />
                      הורדת קובץ Word
                    </Button>
                  )}
                </div>
              </div>
            </footer>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
