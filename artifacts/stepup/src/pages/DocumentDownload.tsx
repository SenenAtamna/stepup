import React, { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";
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
  const [error, setError] = useState("");
  const [redeeming, setRedeeming] = useState(false);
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
    try {
      const { signedUrl } = await redeemDocumentDownload(token);
      try {
        sessionStorage.removeItem(DOCUMENT_DOWNLOAD_TOKEN_KEY);
      } catch {
        // Ignore storage cleanup failures after a successful redemption.
      }
      // The signed URL is intentionally neither rendered nor logged.
      window.location.assign(signedUrl);
    } catch {
      // Allow the visible retry button to make a fresh request after a real
      // failure. A successful request navigates away/downloads immediately.
      redeemingTokenRef.current = null;
      setError("לא ניתן לפתוח את המסמך. ייתכן שהקישור אינו תקף או שפג תוקפו.");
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
  if (!session) {
    const returnPath = token
      ? `${documentDownloadReturnPath()}?token=${encodeURIComponent(token)}`
      : documentDownloadReturnPath();
    return <Navigate to={`/auth?returnTo=${encodeURIComponent(returnPath)}`} replace />;
  }

  return (
    <main dir="rtl" className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
      <section className="max-w-sm w-full rounded-2xl bg-white border p-6 text-center space-y-4">
        {!token ? (
          <>
            <AlertCircle className="w-9 h-9 mx-auto text-amber-600" />
            <h1 className="font-bold">לא נמצא קישור למסמך</h1>
            <p className="text-sm text-slate-600">אנא פתחו שוב את הקישור שנשלח אליכם.</p>
          </>
        ) : error ? (
          <>
            <AlertCircle className="w-9 h-9 mx-auto text-amber-600" />
            <h1 className="font-bold">לא ניתן לפתוח את המסמך</h1>
            <p className="text-sm text-slate-600">{error}</p>
            <Button onClick={redeem} disabled={redeeming} className="gap-2">
              {redeeming ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              נסה שוב
            </Button>
          </>
        ) : (
          <>
            <Loader2 className="w-9 h-9 mx-auto text-primary animate-spin" />
            <h1 className="font-bold">פותחים את המסמך</h1>
            <p className="text-sm text-slate-600">המסמך יורד באופן מאובטח.</p>
          </>
        )}
      </section>
    </main>
  );
};

export default DocumentDownload;