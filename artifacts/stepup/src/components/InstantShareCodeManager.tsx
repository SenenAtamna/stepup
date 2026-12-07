import React, { useCallback, useEffect, useState } from "react";
import {
  createInstantShareCode,
  listInstantShareCodes,
  revokeInstantShareCode,
  type InstantShareCodeEntry,
  type InstantShareCodeCreateInput,
} from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { invokeApi } from "@/lib/apiClient";
import { revokeReportShare } from "@/lib/report-sharing";
import { showError, showSuccess } from "@/utils/toast";
import { ChevronDown, ChevronUp, Clipboard, Loader2, MessageCircle, Shield, UserRound, X } from "lucide-react";

type ScopeType = InstantShareCodeCreateInput["scopeType"];

function formatShareDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat("he-IL", { dateStyle: "short", timeStyle: "short" }).format(date);
}

export function InstantShareCodeManager({
  scopeType,
  resourceId,
  childId,
  allowPlanPermissions = false,
}: {
  scopeType: ScopeType;
  resourceId: string;
  childId: string;
  allowPlanPermissions?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [codes, setCodes] = useState<InstantShareCodeEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState<"viewer" | "contributor">("viewer");
  const [canReview, setCanReview] = useState(false);
  const [issuedCode, setIssuedCode] = useState<{ code: string; expiresAt: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await listInstantShareCodes({ scopeType, resourceId });
      setCodes(result.codes);
    } catch {
      showError("לא ניתן לטעון את קודי השיתוף כרגע.");
    } finally {
      setLoading(false);
    }
  }, [resourceId, scopeType]);

  useEffect(() => {
    if (open) void load();
  }, [load, open]);

  const createCode = async () => {
    if (busy) return;
    setBusy(true);
    setIssuedCode(null);
    try {
      const result = await createInstantShareCode({
        scopeType,
        resourceId,
        childId,
        role: allowPlanPermissions || scopeType === "private_ecological_tala" ? role : "viewer",
        canReview: allowPlanPermissions && scopeType === "private_shared_plan" && role === "contributor" && canReview,
      });
      setIssuedCode({ code: result.code, expiresAt: result.expiresAt });
      showSuccess("נוצר קוד חד־פעמי. העתיקו או שלחו אותו לפני שיסתיים תוקפו.");
      await load();
    } catch {
      showError("לא ניתן ליצור קוד שיתוף כרגע.");
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async () => {
    if (!issuedCode) return;
    try {
      await navigator.clipboard.writeText(issuedCode.code);
      showSuccess("הקוד הועתק");
    } catch {
      showError("לא ניתן להעתיק אוטומטית. אפשר לסמן ולהעתיק את הקוד.");
    }
  };

  const sendByWhatsApp = () => {
    if (!issuedCode) return;
    const kind = scopeType === "report_view"
      ? "מסמך לצפייה בלבד"
      : scopeType === "private_ecological_tala" ? "תל״א אקולוגית פרטית" : "תוכנית פרטית משותפת";
    const joinUrl = new URL(`${import.meta.env.BASE_URL}sharing`, window.location.origin).toString();
    const message = `קוד שיתוף ל${kind} ב-StepUp: ${issuedCode.code}\nהצטרפות: ${joinUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  };

  const cancelCode = async (codeId: string) => {
    setBusy(true);
    try {
      await revokeInstantShareCode(codeId);
      showSuccess("קוד השיתוף בוטל");
      await load();
    } catch {
      showError("לא ניתן לבטל את הקוד. ייתכן שכבר מומש.");
    } finally {
      setBusy(false);
    }
  };

  const removeAccess = async (code: InstantShareCodeEntry) => {
    if (!code.grantedAccessId) return;
    setBusy(true);
    try {
      if (scopeType === "report_view") {
        await revokeReportShare(code.grantedAccessId);
      } else if (scopeType === "private_ecological_tala") {
        const result = await invokeApi(`children/${childId}/private-ecological/access/${code.grantedAccessId}`, {}, { method: "DELETE" });
        if (result.error) throw result.error;
        window.dispatchEvent(new Event("private-ecological-access-changed"));
      } else {
        const result = await invokeApi(`private-plans/access/${code.grantedAccessId}`, {}, { method: "DELETE" });
        if (result.error) throw result.error;
      }
      showSuccess("הגישה הוסרה");
      await load();
    } catch {
      showError("לא ניתן להסיר את הגישה כרגע.");
    } finally {
      setBusy(false);
    }
  };

  const statusFor = (code: InstantShareCodeEntry) => {
    if (code.revokedAt) return "בוטל";
    if (code.redeemedAt) {
      if (code.grantedAccessStatus === "revoked") return "הגישה הוסרה";
      return `מומש ${formatShareDateTime(code.redeemedAt)}`;
    }
    if (new Date(code.expiresAt).getTime() <= Date.now()) return `פג תוקף ${formatShareDateTime(code.expiresAt)}`;
    return `בתוקף עד ${formatShareDateTime(code.expiresAt)}`;
  };

  return (
    <section className="rounded-xl border bg-white p-3" dir="rtl" data-testid={`instant-share-manager-${resourceId}`}>
      <Button
        type="button"
        variant="outline"
        className="w-full justify-between"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        data-testid={`button-toggle-instant-share-${resourceId}`}
      >
        <span className="flex items-center gap-2"><Shield className="h-4 w-4" />יצירת קוד שיתוף מיידי</span>
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </Button>
      {open && <div className="mt-3 space-y-3">
        {(allowPlanPermissions || scopeType === "private_ecological_tala") && <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={`instant-share-role-${resourceId}`}>הרשאה</Label>
            <select
              id={`instant-share-role-${resourceId}`}
              value={role}
              onChange={(event) => {
                const next = event.target.value === "contributor" ? "contributor" : "viewer";
                setRole(next);
                if (next === "viewer") setCanReview(false);
              }}
              className="min-h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              data-testid={`select-instant-share-role-${resourceId}`}
            >
              <option value="viewer">{scopeType === "private_ecological_tala" ? "צפייה בגרסה סופית" : "צפייה וייצוא בלבד"}</option>
              <option value="contributor">{scopeType === "private_ecological_tala" ? "שמירת תצפית מקצועית" : "תרומה ועריכה"}</option>
            </select>
          </div>
          {allowPlanPermissions && role === "contributor" && <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input
              type="checkbox"
              checked={canReview}
              onChange={(event) => setCanReview(event.target.checked)}
              data-testid={`checkbox-instant-share-review-${resourceId}`}
            />
            הרשאת בדיקה מקצועית
          </label>}
        </div>}
        <p className="text-xs text-slate-600">
          הקוד תקף ל־30 דקות, ניתן למימוש פעם אחת, ומעניק גישה רק למשאב הזה. הוא לא נשלח בדוא״ל ולא פותח גישה לתיק הילד או לארגון.
        </p>
        <Button type="button" onClick={() => void createCode()} disabled={busy} data-testid={`button-create-instant-share-${resourceId}`}>
          {busy ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Shield className="ml-2 h-4 w-4" />}
          יצירת קוד
        </Button>

        {issuedCode && <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-xs text-emerald-900">הקוד יוצג כאן פעם אחת בלבד. תוקף עד: {formatShareDateTime(issuedCode.expiresAt)}.</p>
          <output className="block select-all rounded-md bg-white p-3 text-center font-mono text-base font-bold tracking-wider" dir="ltr" data-testid="text-generated-share-code">
            {issuedCode.code}
          </output>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void copyCode()} data-testid="button-copy-instant-share-code">
              <Clipboard className="ml-1 h-4 w-4" />העתקת קוד
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={sendByWhatsApp} data-testid="button-whatsapp-instant-share-code">
              <MessageCircle className="ml-1 h-4 w-4" />שליחה ב־WhatsApp
            </Button>
          </div>
        </div>}

        <div className="space-y-2 border-t pt-3">
          <h4 className="text-sm font-semibold">קודים ושיתופים שמומשו</h4>
          {loading ? <p role="status" className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />טוען…</p>
            : codes.length === 0 ? <p className="text-xs text-slate-500">עדיין לא נוצרו קודים למשאב הזה.</p>
              : codes.map((code) => {
                const isExpired = new Date(code.expiresAt).getTime() <= Date.now();
                const canCancel = !code.redeemedAt && !code.revokedAt && !isExpired;
                const canRemoveAccess = Boolean(code.redeemedAt && code.grantedAccessId && code.grantedAccessStatus === "accepted");
                const roleLabel = scopeType === "private_ecological_tala"
                  ? code.role === "contributor" ? "תצפית מקצועית" : "צפייה בגרסה סופית"
                  : code.role === "contributor" ? "תרומה ועריכה" : "צפייה בלבד";
                return <div key={code.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3 text-xs" data-testid={`instant-share-code-row-${code.id}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{roleLabel}{code.canReview ? " · בדיקה מקצועית" : ""}</strong>
                      <Badge variant="outline">{statusFor(code)}</Badge>
                    </div>
                    {code.redeemedAt && <p className="mt-1 flex items-center gap-1 text-slate-600">
                      <UserRound className="h-3.5 w-3.5" />
                      מומש על ידי {code.redeemedBy?.fullName || "משתמש/ת StepUp"}
                      {code.redeemedBy?.profession ? ` · ${code.redeemedBy.profession}` : ""}
                    </p>}
                  </div>
                  {canRemoveAccess && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void removeAccess(code)} data-testid={`button-remove-instant-share-access-${code.id}`}>
                    <X className="ml-1 h-3.5 w-3.5" />הסרת גישה
                  </Button>}
                  {canCancel && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void cancelCode(code.id)} data-testid={`button-cancel-instant-share-code-${code.id}`}>
                    <X className="ml-1 h-3.5 w-3.5" />ביטול קוד
                  </Button>}
                </div>;
              })}
        </div>
      </div>}
    </section>
  );
}
