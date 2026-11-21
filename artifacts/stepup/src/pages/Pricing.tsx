import React from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";
import PlanInformation from "@/components/public/PlanInformation";
import { AdminWhatsAppHelp } from "@/components/AdminWhatsAppHelp";
import { DEFAULT_FREE_CHILD_LIMIT } from "@workspace/stepup-catalog";
import type { MultiPatientUpgradePlan, MultiPatientUpgradeRequest } from "@/lib/models";

export default function PricingPage() {
  const { user, loading } = useAuth();
  return (
    <PlanInformation>
      {loading ? (
        <p className="text-sm text-slate-500" role="status">בודק חיבור לחשבון…</p>
      ) : user ? <UpgradeRequests key={user.id} /> : (
        <Button asChild variant="outline">
          <Link to="/auth">כניסה לשליחת בקשת הרחבה ולצפייה בסטטוס</Link>
        </Button>
      )}
    </PlanInformation>
  );
}

/** Mounted only for signed-in visitors; no account data is part of static HTML. */
function UpgradeRequests() {
  const [plan, setPlan] = React.useState<MultiPatientUpgradePlan>("monthly");
  const [requests, setRequests] = React.useState<MultiPatientUpgradeRequest[]>([]);
  const [requestsLoading, setRequestsLoading] = React.useState(true);
  const [requesting, setRequesting] = React.useState(false);

  const fetchRequests = React.useCallback(async () => {
    setRequestsLoading(true);
    try {
      const { data, error } = await invokeApi("upgrade-requests", { action: "list" });
      if (error) throw error;
      setRequests(Array.isArray(data?.requests) ? data.requests : []);
    } catch (error: any) {
      showError(error?.message || "לא ניתן לטעון את סטטוס בקשת ההרחבה");
    } finally {
      setRequestsLoading(false);
    }
  }, []);

  React.useEffect(() => { void fetchRequests(); }, [fetchRequests]);
  const latestRequest = requests[0];
  const submitRequest = async () => {
    setRequesting(true);
    try {
      const { data, error } = await invokeApi("upgrade-requests", { action: "create", plan });
      if (error) throw error;
      if (!data?.request) throw new Error("תשובת השרת אינה תקינה");
      setRequests((current) => [data.request, ...current]);
      showSuccess("הבקשה נשלחה למנהל המערכת");
    } catch (error: any) {
      showError(error?.message || "לא ניתן לשלוח את הבקשה כרגע");
      await fetchRequests();
    } finally {
      setRequesting(false);
    }
  };
  const statusCopy: Record<string, { label: string; className: string }> = {
    pending: { label: "ממתינה לטיפול", className: "bg-amber-100 text-amber-800" },
    approved: { label: "אושרה — ממתינה להפעלה", className: "bg-blue-100 text-blue-800" },
    rejected: { label: "נדחתה", className: "bg-rose-100 text-rose-800" },
    resolved: { label: "טופלה", className: "bg-emerald-100 text-emerald-800" },
  };

  return (
    <div className="rounded-2xl border border-primary/10 bg-primary/[0.03] p-4 space-y-4">
      <Link to="/dashboard" className="text-primary hover:underline">חזרה לדאשבורד</Link>
      <div>
        <p className="font-bold text-slate-900">שליחת בקשת הרחבה</p>
        <p className="text-xs text-slate-500 mt-1">בחרו מסלול מועדף. הבקשה תישמר במערכת, ללא חיוב באתר.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {([
          { value: "monthly" as const, title: "חודשי" },
          { value: "annual" as const, title: "שנתי" },
        ]).map((option) => (
          <button key={option.value} type="button" onClick={() => setPlan(option.value)}
            className={`rounded-xl border p-3 text-right transition-colors ${
              plan === option.value ? "border-primary bg-primary/10 ring-1 ring-primary" : "border-slate-200 bg-white hover:border-primary/40"
            }`} aria-pressed={plan === option.value}>
            <span className="block text-sm font-bold text-slate-900">יותר מ־{DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים · {option.title}</span>
            <span className="block text-xs text-slate-500 mt-1">הרחבת חשבון בתיאום מול מנהל המערכת</span>
          </button>
        ))}
      </div>
      <div
        className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        data-testid="pricing-request-actions"
      >
        <Button
          type="button"
          onClick={submitRequest}
          disabled={requesting || latestRequest?.status === "pending"}
          className="h-11 w-full"
        >
          {requesting ? <Loader2 className="w-4 h-4 animate-spin ml-2" /> : null}
          {latestRequest?.status === "pending" ? "בקשה ממתינה לטיפול" : "שליחת בקשת הרחבה"}
        </Button>
        <AdminWhatsAppHelp preset="upgrade" label="בקשת הרחבה מול מנהל המערכת" />
      </div>
      {requestsLoading ? (
        <p className="text-xs text-slate-500 flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" /> טוען סטטוס בקשה…</p>
      ) : latestRequest ? (
        <div className="rounded-xl bg-white border border-slate-200 p-3 text-sm space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-800">הבקשה האחרונה שלך</span>
            <Badge className={statusCopy[latestRequest.status]?.className}>{statusCopy[latestRequest.status]?.label || latestRequest.status}</Badge>
          </div>
          <p className="text-xs text-slate-500">מסלול: {latestRequest.plan === "annual" ? "שנתי" : "חודשי"}</p>
          {latestRequest.status === "approved" ? (
            <p className="text-xs text-blue-700">האישור אינו מפעיל חיוב אוטומטי. מנהל המערכת ישלים את ההפעלה ידנית.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
