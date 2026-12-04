import React, { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { AlertCircle, CheckCircle2, Download, FileText, Loader2, RefreshCw, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/AuthProvider";
import {
  DOCUMENT_DOWNLOAD_TOKEN_KEY,
  documentDownloadReturnPath,
  ECOLOGICAL_DOCUMENT_DOWNLOAD_TOKEN_KEY,
  ecologicalDocumentDownloadReturnPath,
  ORGANIZATION_DOCUMENT_DOWNLOAD_TOKEN_KEY,
  organizationDocumentDownloadReturnPath,
  SESSION_PREPARATION_DOCX_TOKEN_KEY,
  sessionPreparationDocxDownloadReturnPath,
} from "@/lib/document-delivery";
import {
  redeemDocumentDownload,
  redeemOrganizationDocumentDownload,
  redeemOrganizationEcologicalDocumentDownload,
  redeemSessionPreparationDocx,
} from "@/lib/smartContent";
import { buildExportFilename } from "@/lib/export-filename";
import { sanitizeDocxPreviewHtml } from "@/lib/docx-preview";

type DocumentDownloadProps = { organization?: boolean; ecological?: boolean; preparation?: boolean };

const DocumentDownload = ({ organization = false, ecological = false, preparation = false }: DocumentDownloadProps) => {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const tokenStorageKey = preparation
    ? SESSION_PREPARATION_DOCX_TOKEN_KEY
    : ecological
    ? ECOLOGICAL_DOCUMENT_DOWNLOAD_TOKEN_KEY
    : organization ? ORGANIZATION_DOCUMENT_DOWNLOAD_TOKEN_KEY : DOCUMENT_DOWNLOAD_TOKEN_KEY;
  const returnPath = preparation
    ? sessionPreparationDocxDownloadReturnPath()
    : ecological
    ? ecologicalDocumentDownloadReturnPath()
    : organization ? organizationDocumentDownloadReturnPath() : documentDownloadReturnPath();
  const documentLabel = preparation
    ? "הכנת המפגש"
    : ecological ? "התל״א האקולוגית" : organization ? "הדוח הארגוני" : "המסמך";
  const missingLinkTitle = preparation
    ? "לא נמצא קישור להכנת המפגש"
    : ecological ? "לא נמצא קישור לתל״א האקולוגית" : organization ? "לא נמצא קישור לדוח הארגוני" : "לא נמצא קישור למסמך";
  const preparingTarget = preparation
    ? "להכנת המפגש"
    : ecological ? "לתל״א האקולוגית" : organization ? "לדוח הארגוני" : "למסמך";
  const [token, setToken] = useState<string | null>(null);
  const [tokenReady, setTokenReady] = useState(false);
  const [error, setError] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [documentBlob, setDocumentBlob] = useState<Blob | null>(null);
  const [fileName, setFileName] = useState(() => buildExportFilename(documentLabel, undefined, "docx"));
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewWarning, setPreviewWarning] = useState("");
  const [shareWarning, setShareWarning] = useState("");
  const redeemingTokenRef = useRef<string | null>(null);

  useEffect(() => {
    const tokenFromUrl = new URLSearchParams(window.location.search).get("token");
    let storedToken: string | null = null;
    try {
      storedToken = sessionStorage.getItem(tokenStorageKey);
    } catch {
      // Private browsing can disable storage; the URL token still works while
      // the user remains on this page.
    }
    const capturedToken = tokenFromUrl || storedToken;
    if (tokenFromUrl) {
      try {
        sessionStorage.setItem(tokenStorageKey, tokenFromUrl);
      } catch {
        // Keep the token in component state if storage is unavailable.
      }
    }
    setToken(capturedToken);
    setTokenReady(true);
  }, [tokenStorageKey]);

  // Keep the token in the URL while unauthenticated so the auth redirect can
  // carry it even when sessionStorage is unavailable. Once authenticated, make
  // the address clean before redeeming the single-use token.
  useEffect(() => {
    if (!session || !token || !window.location.search) return;
    navigate(returnPath, { replace: true });
  }, [navigate, returnPath, session, token]);

  const redeem = async () => {
    if (!token || redeeming || redeemingTokenRef.current === token) return;
    // Route/session changes and development effect replays can invoke this
    // callback more than once before React commits the state update. The
    // delivery token is single-use, so protect the request synchronously.
    redeemingTokenRef.current = token;
    setRedeeming(true);
    setError("");
    setPreviewWarning("");
    setDocumentBlob(null);
    try {
      const result = preparation
        ? await redeemSessionPreparationDocx(token)
        : ecological
        ? await redeemOrganizationEcologicalDocumentDownload(token)
        : await (organization
          ? redeemOrganizationDocumentDownload(token)
          : redeemDocumentDownload(token));
      const blob = "blob" in result ? result.blob : null;
      const secureUrl = "signedUrl" in result ? result.signedUrl : null;
      setSignedUrl(secureUrl);
      if (blob) setDocumentBlob(blob);
      setFileName(buildExportFilename(documentLabel, undefined, "docx"));
      try {
        sessionStorage.removeItem(tokenStorageKey);
      } catch {
        // Ignore storage cleanup failures after a successful redemption.
      }

      try {
        const previewBlob = blob ?? await (async () => {
          const response = await fetch(secureUrl!);
          if (!response.ok) throw new Error(`preview request failed: ${response.status}`);
          return response.blob();
        })();
        setDocumentBlob(previewBlob);
        const { default: mammoth } = await import("mammoth");
        const converted = await mammoth.convertToHtml(
          { arrayBuffer: await previewBlob.arrayBuffer() },
          { externalFileAccess: false },
        );
        setPreviewHtml(sanitizeDocxPreviewHtml(converted.value));
        if (converted.messages.length > 0) {
          setPreviewWarning("חלק מהעיצוב של מסמך Word עשוי להיראות מעט שונה בתצוגה המקדימה.");
        }
      } catch {
        // The secure URL is still available for an explicit download even if
        // client-side Word rendering is unavailable on this device.
        setPreviewWarning("לא ניתן להציג תצוגה מקדימה במכשיר הזה. אפשר להוריד את הקובץ המאובטח.");
      }
    } catch {
      // Allow the visible retry button to make a fresh request after a real
      // failure. A successful request leaves the secure URL on this page.
      redeemingTokenRef.current = null;
      setError("לא ניתן לפתוח את המסמך. ייתכן שהקישור אינו תקף או שפג תוקפו. בקשו שליחה חדשה אם הבעיה נמשכת.");
    } finally {
      setRedeeming(false);
    }
  };

  useEffect(() => {
    if (session && token) void redeem();
    // redeem is intentionally triggered when auth/token availability changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, token, organization, ecological, preparation, tokenStorageKey]);

  if (loading) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="animate-spin" /></div>;
  if (!tokenReady) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="animate-spin" /></div>;
  if (!session) {
    const authReturnPath = token
      ? `${returnPath}?token=${encodeURIComponent(token)}`
      : returnPath;
    return <Navigate to={`/auth?returnTo=${encodeURIComponent(authReturnPath)}`} replace />;
  }

  const download = () => {
    if (!signedUrl && !documentBlob) return;
    const downloadUrl = documentBlob ? URL.createObjectURL(documentBlob) : signedUrl!;
    const anchor = document.createElement("a");
    anchor.href = downloadUrl;
    anchor.download = fileName;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    if (documentBlob) window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 60_000);
  };

  const share = async () => {
    if (!documentBlob) {
      setShareWarning("השיתוף אינו זמין כרגע. אפשר להוריד את קובץ Word.");
      return;
    }
    setShareWarning("");
    try {
      const file = new File([documentBlob], fileName, {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      if (
        typeof navigator.share !== "function"
        || typeof navigator.canShare !== "function"
        || !navigator.canShare({ files: [file] })
      ) {
        setShareWarning("השיתוף בקבצים אינו נתמך במכשיר הזה. אפשר להוריד את קובץ Word.");
        return;
      }
      await navigator.share({ files: [file], title: documentLabel });
    } catch (shareError) {
      if (shareError instanceof DOMException && shareError.name === "AbortError") return;
      setShareWarning("לא ניתן לפתוח את אפשרויות השיתוף. אפשר להוריד את קובץ Word.");
    }
  };

  return (
    <main dir="rtl" className="min-h-screen bg-slate-50 p-4 sm:p-6">
      <section className="mx-auto max-w-4xl rounded-2xl bg-white border shadow-sm overflow-hidden">
        {!token ? (
          <div className="p-6 text-center space-y-4">
            <AlertCircle className="w-9 h-9 mx-auto text-amber-600" />
            <h1 className="font-bold">{missingLinkTitle}</h1>
            <p className="text-sm text-slate-600">אנא פתחו שוב את הקישור שנשלח אליכם.</p>
          </div>
        ) : error ? (
          <div className="max-w-sm mx-auto p-6 text-center space-y-4">
            <AlertCircle className="w-9 h-9 mx-auto text-amber-600" />
            <h1 className="font-bold">לא ניתן לפתוח את {documentLabel}</h1>
            <p className="text-sm text-slate-600">{error}</p>
            <Button onClick={redeem} disabled={redeeming} className="gap-2">
              {redeeming ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              נסה שוב
            </Button>
          </div>
        ) : signedUrl || documentBlob ? (
          <>
            <header className="border-b bg-white px-5 py-5 sm:px-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-xl bg-primary/10 p-2 text-primary">
                  <FileText className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-sm text-slate-500">{documentLabel} מוכן</p>
                  <h1 className="text-lg font-bold text-slate-900 break-words">{fileName}</h1>
                </div>
              </div>
              <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                <Button onClick={() => void share()} variant="outline" className="gap-2">
                  <Share2 className="h-4 w-4" />
                  שיתוף / שמירה בקבצים
                </Button>
                <Button onClick={download} className="gap-2">
                  <Download className="h-4 w-4" />
                  הורדת קובץ Word
                </Button>
              </div>
            </header>
            <div className="bg-slate-100 p-3 sm:p-6">
              <div className="mx-auto max-w-3xl bg-white min-h-[30rem] rounded-lg border shadow-sm p-5 sm:p-10">
                {previewHtml ? (
                  <article
                    className="prose prose-slate max-w-none text-right leading-8 [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:text-xl [&_h2]:font-bold [&_h3]:text-lg [&_h3]:font-bold [&_p]:my-3 [&_ul]:pr-6 [&_ol]:pr-6"
                    dangerouslySetInnerHTML={{ __html: previewHtml }}
                  />
                ) : (
                  <div className="flex min-h-[24rem] flex-col items-center justify-center gap-3 text-center text-slate-500">
                    <FileText className="h-10 w-10 text-slate-300" />
                    <p>התצוגה המקדימה אינה זמינה כרגע.</p>
                    <Button variant="outline" onClick={download} className="gap-2">
                      <Download className="h-4 w-4" />
                      הורדת המסמך
                    </Button>
                  </div>
                )}
              </div>
            </div>
            <footer className="flex items-start gap-2 border-t px-5 py-4 text-sm text-slate-500 sm:px-8">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <p>{documentLabel} נפתח באזור המאובטח של StepUp.</p>
                {previewWarning && <p className="mt-1">{previewWarning}</p>}
                {shareWarning && <p role="status" className="mt-1 text-amber-700">{shareWarning}</p>}
              </div>
            </footer>
          </>
        ) : (
          <div className="max-w-sm mx-auto p-6 text-center space-y-4">
            <Loader2 className="w-9 h-9 mx-auto text-primary animate-spin" />
            <h1 className="font-bold">מכינים תצוגה מקדימה {preparingTarget}</h1>
            <p className="text-sm text-slate-600">המסמך יופיע כאן, ולאחר מכן תוכלו לבחור להוריד אותו.</p>
          </div>
        )}
      </section>
    </main>
  );
};

function sanitizePreviewHtml(html: string): string {
  const document = new DOMParser().parseFromString(html, "text/html");
  document.querySelectorAll("script,style,iframe,object,embed,form,link,meta").forEach((node) => {
    node.remove();
  });
  document.querySelectorAll("*").forEach((element) => {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase();
      if (name.startsWith("on")) {
        element.removeAttribute(attribute.name);
        continue;
      }
      if (name === "href") {
        if (!/^(https?:|mailto:)/i.test(attribute.value)) element.removeAttribute(attribute.name);
        continue;
      }
      if (name === "src") {
        if (!/^data:image\//i.test(attribute.value)) element.removeAttribute(attribute.name);
        continue;
      }
      if (!["class", "dir", "lang", "colspan", "rowspan"].includes(name)) {
        element.removeAttribute(attribute.name);
      }
    }
  });
  return document.body.innerHTML;
}

export default DocumentDownload;