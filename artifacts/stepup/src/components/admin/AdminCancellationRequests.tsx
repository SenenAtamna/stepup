import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock3, Loader2, RefreshCw, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";

type CancellationStatus = "pending" | "processing" | "completed" | "rejected" | "withdrawn";

type CancellationRequest = {
  id: string;
  user_id: string | null;
  organization_id: string | null;
  request_type: "subscription" | "transaction";
  details: string | null;
  status: CancellationStatus;
  requested_at: string;
  resolved_at: string | null;
  admin_notes: string | null;
  full_name: string | null;
  email: string | null;
};

const labels: Record<CancellationStatus, string> = {
  pending: "ממתינה",
  processing: "בטיפול",
  completed: "טופלה",
  rejected: "נדחתה",
  withdrawn: "נמשכה",
};

function dateTimeLabel(value: string) {
  return new Date(value).toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" });
}

export function AdminCancellationRequests() {
  const [requests, setRequests] = useState<CancellationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const { data, error } = await invokeApi(
        "admin/cancellation-requests",
        {},
        { method: "GET" },
      );
      if (error) throw error;
      setRequests(Array.isArray(data?.requests) ? data.requests : []);
    } catch (error: any) {
      setLoadError(error?.message || "לא ניתן לטעון את בקשות הביטול");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const updateStatus = async (requestId: string, status: "processing" | "completed" | "rejected") => {
    setBusyId(requestId);
    try {
      const { data, error } = await invokeApi("admin/cancellation-requests", {
        request_id: requestId,
        status,
      });
      if (error) throw error;
      if (data?.subscription_changed !== false) {
        throw new Error("תשובת השרת אינה תואמת: נדרש לוודא שלא בוצע שינוי במנוי");
      }
      showSuccess("סטטוס הבקשה עודכן; לא בוצע ביטול אוטומטי");
      await load();
    } catch (error: any) {
      showError(error?.message || "לא ניתן לעדכן את הבקשה");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="border border-[#d8e5e2] bg-white" dir="rtl" data-testid="admin-cancellation-requests">
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-lg text-[#1c4841]">בקשות לביטול מנוי או עסקה</CardTitle>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            עדכון הסטטוס מתעד טיפול בלבד ואינו מבטל מנוי, הרשאה או חיוב באופן אוטומטי.
          </p>
        </div>
        <Button type="button" variant="outline" size="icon" onClick={() => void load()} disabled={loading} aria-label="רענון בקשות ביטול">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {loadError ? (
          <div role="alert" className="flex flex-col gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 sm:flex-row sm:items-center sm:justify-between">
            <span>{loadError}</span>
            <Button type="button" variant="outline" onClick={() => void load()}>ניסיון חוזר</Button>
          </div>
        ) : loading && requests.length === 0 ? (
          <p role="status" className="flex items-center gap-2 py-4 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> טוען בקשות…
          </p>
        ) : requests.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 px-4 py-7 text-center text-sm text-slate-500">
            אין בקשות ביטול רשומות.
          </p>
        ) : (
          requests.map((request) => (
            <article key={request.id} className="rounded-xl border border-slate-200 p-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-slate-900">{request.full_name || "משתמש/ת"}</h3>
                    <Badge variant="outline" className={request.status === "pending" ? "border-amber-200 bg-amber-50 text-amber-800" : request.status === "processing" ? "border-blue-200 bg-blue-50 text-blue-800" : "border-slate-200 bg-slate-50 text-slate-600"}>
                      {labels[request.status]}
                    </Badge>
                    <Badge variant="secondary">{request.request_type === "subscription" ? "ביטול מנוי" : "ביטול עסקה"}</Badge>
                  </div>
                  <p className="break-all text-xs text-slate-500">{request.email || "אין כתובת דוא״ל זמינה"}</p>
                  <p className="text-xs text-slate-500">נשלחה: {dateTimeLabel(request.requested_at)}</p>
                  {request.details ? <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{request.details}</p> : null}
                </div>
                {["pending", "processing"].includes(request.status) ? (
                  <div className="flex flex-wrap gap-2 md:justify-end">
                    {request.status === "pending" ? (
                      <Button type="button" variant="outline" disabled={busyId === request.id} onClick={() => void updateStatus(request.id, "processing")} className="gap-2">
                        {busyId === request.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock3 className="h-4 w-4" />}
                        תחילת טיפול
                      </Button>
                    ) : null}
                    <Button type="button" disabled={busyId === request.id} onClick={() => void updateStatus(request.id, "completed")} className="gap-2">
                      <CheckCircle2 className="h-4 w-4" /> סיום טיפול
                    </Button>
                    <Button type="button" variant="outline" disabled={busyId === request.id} onClick={() => void updateStatus(request.id, "rejected")} className="gap-2 text-rose-700">
                      <XCircle className="h-4 w-4" /> דחייה
                    </Button>
                  </div>
                ) : null}
              </div>
              {request.admin_notes ? <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">הערת טיפול: {request.admin_notes}</p> : null}
            </article>
          ))
        )}
      </CardContent>
    </Card>
  );
}
