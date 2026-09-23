import React, { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import mammoth from "mammoth";
import { AlertCircle, CheckCircle2, Download, FileText, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/AuthProvider";
import {
  DOCUMENT_DOWNLOAD_TOKEN_KEY,
  documentDownloadReturnPath,
} from "@/lib/document-delivery";
import { redeemDocumentDownload } from "@/lib/smartContent";

const DocumentDownload = () => {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const [token, setToken] = useState<string | null>(null);
  const [tokenReady, setTokenReady] = useState(false);
  const [error, setError] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState("מסמך.docx");
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewWarning, setPreviewWarning] = useState("");
  const redeemingTokenRef = useRef<string | null>(null);

  useEffect(() => {
    const tokenFromUrl = new URLSearchParams(window.location.search).get("token");
    let storedToken: string | null = null;
    try {
      storedToken = sessionStorage.getItem(DOCUMENT_DOWNLOAD_TOKEN_KEY);
    } catch {
      // Private browsing can disable storage; the URL token still works while
      // the user remains on this page.
    }
    const capturedToken = tokenFromUrl || storedToken;
    if (tokenFromUrl) {
      try {
        sessionStorage.setItem(DOCUMENT_DOWNLOAD_TOKEN_KEY, tokenFromUrl);
      } catch {
        // Keep the token in component state if storage is unavailable.
      }
    }
    setToken(capturedToken);
    setTokenReady(true);
  }, []);

  // Keep the token in the URL while unauthenticated so the auth redirect can
  // carry it even when sessionStorage is unavailable. Once authenticated, make
  // the address clean before redeeming the single-use token.
  useEffect(() => {
    if (!session || !token || !window.location.search) return;
    navigate(documentDownloadReturnPath(), { replace: true });
  }, [navigate, session, token]);

  const redeem = async () => {
    if (!token || redeeming || redeemingTokenRef.current === token) return;
    // Route/session changes and development effect replays can invoke this
    // callback more than once before React commits the state update. The
    // delivery token is single-use, so protect the request synchronously.
    redeemingTokenRef.current = token;
    setRedeeming(true);
    setError("");
    setPreviewWarning("");
    try {
      const result = await redeemDocumentDownload(token);
      setSignedUrl(result.signedUrl);
      setFileName(result.fileName || "מסמך.docx");
      try {
        sessionStorage.removeItem(DOCUMENT_DOWNLOAD_TOKEN_KEY);
      } catch {
        // Ignore storage cleanup failures after a successful redemption.
      }

      try {
        const response = await fetch(result.signedUrl);
        if (!response.ok) throw new Error(`preview request failed: ${response.status}`);
        const documentBuffer = await response.arrayBuffer();
        const converted = await mammoth.convertToHtml(
          { arrayBuffer: documentBuffer },
          { externalFileAccess: false },
        );
        setPreviewHtml(sanitizePreviewHtml(converted.value));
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
  }, [session, token]);

  if (loading) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="animate-spin" /></div>;
  if (!tokenReady) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="animate-spin" /></div>;
  if (!session) {
    const returnPath = token
      ? `${documentDownloadReturnPath()}?token=${encodeURIComponent(token)}`
      : documentDownloadReturnPath();
    return <Navigate to={`/auth?returnTo=${encodeURIComponent(returnPath)}`} replace />;
  }

  const download = () => {
    if (!signedUrl) return;
    const anchor = document.createElement("a");
    anchor.href = signedUrl;
    anchor.download = fileName;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  return (
    <main dir="rtl" className="min-h-screen bg-slate-50 p-4 sm:p-6">
      <section className="mx-auto max-w-4xl rounded-2xl bg-white border shadow-sm overflow-hidden">
        {!token ? (
          <div className="p-6 text-center space-y-4">
            <AlertCircle className="w-9 h-9 mx-auto text-amber-600" />
            <h1 className="font-bold">לא נמצא קישור למסמך</h1>
            <p className="text-sm text-slate-600">אנא פתחו שוב את הקישור שנשלח אליכם.</p>
          </div>
        ) : error ? (
          <div className="max-w-sm mx-auto p-6 text-center space-y-4">
            <AlertCircle className="w-9 h-9 mx-auto text-amber-600" />
            <h1 className="font-bold">לא ניתן לפתוח את המסמך</h1>
            <p className="text-sm text-slate-600">{error}</p>
            <Button onClick={redeem} disabled={redeeming} className="gap-2">
              {redeeming ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              נסה שוב
            </Button>
          </div>
        ) : signedUrl ? (
          <>
            <header className="border-b bg-white px-5 py-5 sm:px-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-xl bg-primary/10 p-2 text-primary">
                  <FileText className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-sm text-slate-500">המסמך מוכן</p>
                  <h1 className="text-lg font-bold text-slate-900 break-words">{fileName}</h1>
                </div>
              </div>
              <Button onClick={download} className="shrink-0 gap-2">
                <Download className="h-4 w-4" />
                הורדת המסמך
              </Button>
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
                <p>המסמך נפתח באזור המאובטח של StepUp.</p>
                {previewWarning && <p className="mt-1">{previewWarning}</p>}
              </div>
            </footer>
          </>
        ) : (
          <div className="max-w-sm mx-auto p-6 text-center space-y-4">
            <Loader2 className="w-9 h-9 mx-auto text-primary animate-spin" />
            <h1 className="font-bold">מכינים תצוגה מקדימה</h1>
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