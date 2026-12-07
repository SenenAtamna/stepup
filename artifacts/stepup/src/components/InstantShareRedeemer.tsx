import React, { useState } from "react";
import {
  previewInstantShareCode,
  redeemInstantShareCode,
  type InstantShareCodePreview,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, LockKeyhole, Share2, ShieldCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";

export function InstantShareRedeemer() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<InstantShareCodePreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalizedCode = code.trim().toUpperCase().replace(/\s+/g, "");
  const inspect = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setPreview(null);
    setLoadingPreview(true);
    try {
      const result = await previewInstantShareCode({ code: normalizedCode });
      setPreview(result);
    } catch {
      setError("הקוד אינו זמין. בדקו את הקוד או בקשו קוד חדש.");
    } finally {
      setLoadingPreview(false);
    }
  };

  const redeem = async () => {
    if (!preview || redeeming) return;
    setRedeeming(true);
    setError(null);
    try {
      const result = await redeemInstantShareCode({ code: normalizedCode });
      setCode("");
      setPreview(null);
      if (result.scopeType === "report_view") {
        navigate(`/shared-with-me/${encodeURIComponent(result.accessId)}`);
      } else if (result.scopeType === "private_ecological_tala") {
        navigate(`/private-ecological/${encodeURIComponent(result.childId)}?accessId=${encodeURIComponent(result.accessId)}`);
      } else {
        navigate(`/private-shared-plans?accessId=${encodeURIComponent(result.accessId)}`);
      }
    } catch {
      setError("לא ניתן לממש את הקוד. ייתכן שמישהו כבר מימש אותו או שתוקפו הסתיים.");
      setPreview(null);
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <section className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 sm:p-5" dir="rtl" data-testid="instant-share-redeemer">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-white p-2 text-primary"><Share2 className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">הצטרפות עם קוד שיתוף</h2>
          <p className="mt-1 text-sm text-slate-600">הקוד נותן גישה רק לדוח, לתוכנית משותפת או לתל״א אקולוגית פרטית. הוא לא פותח את תיק הילד או הרשאות בארגון.</p>
        </div>
      </div>
      <form onSubmit={inspect} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Input
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setPreview(null);
            setError(null);
          }}
          placeholder="STP-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX"
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={43}
          dir="ltr"
          aria-label="קוד שיתוף"
          data-testid="input-instant-share-code"
        />
        <Button type="submit" variant="outline" disabled={loadingPreview || redeeming || !normalizedCode} data-testid="button-preview-instant-share-code">
          {loadingPreview ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="ml-2 h-4 w-4" />}
          בדיקת הקוד
        </Button>
      </form>
      {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert" data-testid="instant-share-error">{error}</p>}
      {preview && <div className="mt-3 space-y-3 rounded-xl border bg-white p-4" data-testid="instant-share-preview">
        <div>
          <p className="font-semibold">{preview.resourceLabel}</p>
          <p className="mt-1 text-sm text-slate-600">עבור {preview.childName} · שותף על ידי {preview.inviterName || "משתמש/ת StepUp"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-slate-100 px-3 py-1">
            {preview.scopeType === "report_view"
              ? "צפייה בלבד"
              : preview.scopeType === "private_ecological_tala"
                ? preview.role === "contributor" ? "תצפית מקצועית" : "צפייה בלבד"
              : preview.role === "contributor" ? "תרומה ועריכה" : "צפייה וייצוא"}
            {preview.canReview ? " · כולל בדיקה מקצועית" : ""}
          </span>
          <span className="text-slate-500">הקוד יפוג {new Date(preview.expiresAt).toLocaleString("he-IL")}</span>
        </div>
        <p className="flex items-start gap-2 text-xs text-slate-600">
          <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" />
          ההרשאה תוגבל למשאב שמוצג כאן. המימוש חד־פעמי ודורש אישור מפורש.
        </p>
        <Button type="button" onClick={() => void redeem()} disabled={redeeming || loadingPreview} data-testid="button-redeem-instant-share-code">
          {redeeming ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="ml-2 h-4 w-4" />}
          אישור וקבלת גישה
        </Button>
      </div>}
    </section>
  );
}
