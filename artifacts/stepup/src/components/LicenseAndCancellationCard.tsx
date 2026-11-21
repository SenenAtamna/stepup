import React from "react";
import { useCallback, useEffect, useState } from "react";
import { Building2, CreditCard, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";

type LicenseStatus = {
  personal: {
    status: string;
    expires_at: string | null;
    payment_exempt: boolean;
    payment_status: string | null;
  };
  institutional: Array<{
    license_id: string;
    organization_id: string;
    organization_name: string;
    plan_name: string;
    role: string;
    status: string;
    active: boolean;
    starts_at: string;
    expires_at: string | null;
    dpa_accepted: boolean;
  }>;
  pending_cancellation: {
    id: string;
    request_type: "subscription" | "transaction";
    requested_at: string;
    status: "pending" | "processing";
  } | null;
};

const statusLabel: Record<string, string> = {
  free: "אישי · חינמי",
  active: "אישי · פעיל",
  trial: "אישי · ניסיון",
  expired: "פג תוקף",
  canceled: "בוטל",
  cancelled: "בוטל",
  unknown: "לא ידוע",
};

function dateLabel(value: string | null) {
  return value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("he-IL") : "ללא תאריך תפוגה";
}

export function LicenseAndCancellationCard() {
  const [data, setData] = useState<LicenseStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [requestType, setRequestType] = useState<"subscription" | "transaction">("subscription");
  const [loadError, setLoadError] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const { data: response, error } = await invokeApi(
        "account/license-status",
        {},
        { method: "GET" },
      );
      if (error) throw error;
      setData(response as LicenseStatus);
    } catch (error: any) {
      setLoadError(true);
      showError(error?.message || "לא ניתן לטעון את סטטוס הרישיון");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const submitCancellationRequest = async () => {
    setSubmitting(true);
    try {
      const { data: response, error } = await invokeApi("account/cancellation-requests", {
        request_type: requestType,
      });
      if (error) throw error;
      if (!response?.request) throw new Error("לא התקבל אישור לתיעוד הבקשה");
      showSuccess(
        response.already_pending
          ? "כבר קיימת בקשת ביטול פתוחה"
          : "בקשת הביטול תועדה ותטופל על ידי STEPUP",
      );
      await loadStatus();
    } catch (error: any) {
      showError(error?.message || "לא ניתן לתעד את בקשת הביטול");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="border border-slate-200 shadow-sm" dir="rtl" data-testid="license-cancellation-card">
      <CardContent className="space-y-4 p-4 md:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-slate-900">רישיונות וביטול עסקה</h3>
            <p className="mt-1 text-xs leading-5 text-slate-500">הצגת המסלולים המשויכים לחשבון ותיעוד בקשת ביטול.</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="רענון סטטוס רישיון"
            onClick={() => void loadStatus()}
            disabled={loading}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          </Button>
        </div>

        {loading && !data ? (
          <div className="flex items-center gap-2 py-3 text-sm text-slate-500" role="status">
            <Loader2 className="h-4 w-4 animate-spin" /> טוען פרטי רישיון…
          </div>
        ) : loadError && !data ? (
          <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950">
            לא ניתן לטעון כרגע את פרטי הרישיון והבקשות. אפשר לנסות שוב; אפשרויות המנוי והחיוב הקיימות לא השתנו.
            <Button type="button" variant="outline" onClick={() => void loadStatus()} className="mt-3 w-full">ניסיון חוזר</Button>
          </div>
        ) : data ? (
          <>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <CreditCard className="h-4 w-4 text-primary" />
                  מסלול אישי
                </div>
                <Badge variant="outline">{statusLabel[data.personal.status] || data.personal.status}</Badge>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {data.personal.payment_exempt
                  ? "החשבון פטור מתשלום."
                  : `תוקף: ${dateLabel(data.personal.expires_at)}`}
              </p>
            </div>

            <div className="space-y-2">
              {data.institutional.length ? (
                data.institutional.map((license) => (
                  <div
                    key={license.license_id}
                    className="rounded-xl border border-slate-100 bg-white p-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2">
                        <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-800">{license.organization_name}</p>
                          <p className="mt-0.5 text-xs text-slate-500">{license.plan_name}</p>
                        </div>
                      </div>
                      <Badge variant="outline" className={license.active ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-slate-50 text-slate-600"}>
                        {license.active ? "פעיל" : statusLabel[license.status] || license.status}
                      </Badge>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      תוקף: {dateLabel(license.expires_at)} · {license.dpa_accepted ? "הסכם עיבוד מידע אושר" : "הסכם עיבוד מידע לא סומן"}
                    </p>
                  </div>
                ))
              ) : (
                <p className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500">
                  לא משויך כרגע רישיון מוסדי.
                </p>
              )}
            </div>

            <div className="space-y-3 border-t border-slate-100 pt-4">
              {data.pending_cancellation ? (
                <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  קיימת בקשת ביטול {data.pending_cancellation.request_type === "subscription" ? "מנוי" : "עסקה"} פתוחה
                  {" "}מתאריך {dateLabel(data.pending_cancellation.requested_at)}.
                </div>
              ) : (
                <>
                  <label htmlFor="cancellation-request-type" className="block text-sm font-semibold text-slate-700">
                    סוג הבקשה
                  </label>
                  <select
                    id="cancellation-request-type"
                    value={requestType}
                    onChange={(event) => setRequestType(event.target.value as "subscription" | "transaction")}
                    className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-base md:text-sm"
                  >
                    <option value="subscription">ביטול מנוי</option>
                    <option value="transaction">ביטול עסקה</option>
                  </select>
                  <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs leading-5 text-blue-900">
                    הבקשה תתועד עם מועד השליחה ותועבר לטיפול. שליחתה אינה מבטלת את המנוי או העסקה באופן אוטומטי;
                    הטיפול ייעשה בהתאם לתנאים ולהוראות הדין החלות.
                  </p>
                  <Button
                    type="button"
                    className="w-full sm:w-auto"
                    onClick={() => void submitCancellationRequest()}
                    disabled={submitting}
                    data-testid="submit-cancellation-request"
                  >
                    {submitting ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}
                    תיעוד בקשת ביטול
                  </Button>
                </>
              )}
            </div>
          </>
        ) : (
          <p role="alert" className="text-sm text-slate-600">לא ניתן להציג את הנתונים. אפשר לנסות שוב.</p>
        )}
      </CardContent>
    </Card>
  );
}
