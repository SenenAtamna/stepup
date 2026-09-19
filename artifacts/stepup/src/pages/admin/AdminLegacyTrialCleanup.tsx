import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  History,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { invokeApi } from "@/lib/apiClient";
import { AdminDataError } from "@/components/AdminDataError";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { showError, showSuccess } from "@/utils/toast";

type LegacyTrialProfile = {
  id: string;
  subscription_status: string | null;
  subscription_expires_at: string | null;
  payment_method: string | null;
  payment_status: string | null;
  payment_notes: string | null;
};

type EntitlementFieldKey =
  | "subscription_status"
  | "subscription_expires_at"
  | "payment_method"
  | "payment_status"
  | "payment_notes";

type ChangedEntitlementField = {
  key: EntitlementFieldKey;
  label: string;
  previousValue: string;
  refreshedValue: string;
};

type ChangedProfileReview = {
  id: string;
  fields: ChangedEntitlementField[];
};

type SelectionDiscrepancies = {
  removedIds: string[];
  changedIds: string[];
  changedProfiles: ChangedProfileReview[];
};

type CleanupResult = {
  profileIds: string[];
  changedProfileIds: string[];
  changedCount: number;
  executedAt: string;
};

type CleanupHistoryRun = CleanupResult & {
  id: string | null;
};

type ExpirationFilter = "all" | "expired" | "active" | "none";

const subscriptionStatusLabels: Record<string, string> = {
  trial: "תקופת ניסיון",
  active: "פעיל",
  free: "חינמי",
  expired: "פג תוקף",
  cancelled: "בוטל",
};

const paymentStatusLabels: Record<string, string> = {
  paid: "שולם",
  pending: "ממתין",
  unpaid: "לא שולם",
  failed: "נכשל",
};

const expirationFilterLabels: Record<ExpirationFilter, string> = {
  all: "כל תאריכי התוקף",
  expired: "פג תוקף",
  active: "בתוקף",
  none: "ללא תאריך תוקף",
};

const paymentStatusOptions = ["paid", "pending", "unpaid", "failed", "__none__"];
const paymentMethodOptions = ["bit", "bank_transfer", "__none__"];

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("he-IL", {
    dateStyle: "medium",
    timeZone: "Asia/Jerusalem",
  }).format(date);
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("he-IL", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jerusalem",
  }).format(date);
}

function labelFor(values: Record<string, string>, value: string | null) {
  if (!value) return "—";
  return values[value] ?? value;
}

const entitlementFieldDefinitions: Array<{ key: EntitlementFieldKey; label: string }> = [
  { key: "subscription_status", label: "סטטוס מנוי" },
  { key: "subscription_expires_at", label: "תוקף עד" },
  { key: "payment_method", label: "אמצעי תשלום" },
  { key: "payment_status", label: "סטטוס תשלום" },
  { key: "payment_notes", label: "הערות תשלום" },
];

function formatEntitlementValue(key: EntitlementFieldKey, value: string | null) {
  if (key === "subscription_status") return labelFor(subscriptionStatusLabels, value);
  if (key === "subscription_expires_at") return formatDate(value);
  if (key === "payment_status") return labelFor(paymentStatusLabels, value);
  return value || "—";
}

function changedEntitlementFields(previous: LegacyTrialProfile, refreshed: LegacyTrialProfile) {
  return entitlementFieldDefinitions.reduce<ChangedEntitlementField[]>((changedFields, field) => {
    if (previous[field.key] !== refreshed[field.key]) {
      changedFields.push({
        key: field.key,
        label: field.label,
        previousValue: formatEntitlementValue(field.key, previous[field.key]),
        refreshedValue: formatEntitlementValue(field.key, refreshed[field.key]),
      });
    }
    return changedFields;
  }, []);
}

function escapeCsvValue(value: unknown) {
  const text = value == null ? "" : String(value);
  const safeText = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function buildCsv(rows: unknown[][]) {
  return `\ufeff${rows.map((row) => row.map(escapeCsvValue).join(",")).join("\r\n")}\r\n`;
}

export function buildLegacyTrialReviewCsv(profiles: LegacyTrialProfile[]) {
  return buildCsv([
    ["מזהה פרופיל", "סטטוס מנוי", "תוקף עד", "אמצעי תשלום", "סטטוס תשלום", "הערות תשלום"],
    ...profiles.map((profile) => [
      profile.id,
      labelFor(subscriptionStatusLabels, profile.subscription_status),
      profile.subscription_expires_at ?? "",
      profile.payment_method ?? "",
      labelFor(paymentStatusLabels, profile.payment_status),
      profile.payment_notes ?? "",
    ]),
  ]);
}

export function buildLegacyTrialCleanupResultCsv(result: CleanupResult) {
  return buildCsv([
    ["פרטי ביצוע", "ערך"],
    ["מזהים שנשלחו לביצוע", result.profileIds.join(", ")],
    ["מזהים ששונו", result.changedProfileIds.join(", ")],
    ["מספר שינויים", result.changedCount],
    ["זמן ביצוע", result.executedAt],
  ]);
}

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

async function loadSelectedProfiles(profileIds: string[]) {
  const profiles: LegacyTrialProfile[] = [];
  let page = 1;
  let totalCount = profileIds.length;

  do {
    const { data, error: requestError } = await invokeApi("admin/legacy-trial-migration", {
      action: "preview",
      profile_ids: profileIds,
      page,
      page_size: 500,
      profile_id_search: "",
      payment_status: "all",
      payment_method: "all",
      expiration_filter: "all",
    });
    if (requestError) throw requestError;

    const pageProfiles = (data?.profiles ?? []) as LegacyTrialProfile[];
    profiles.push(...pageProfiles);
    totalCount = Number(data?.total_count ?? data?.count ?? profiles.length);
    page += 1;
    if (pageProfiles.length === 0) break;
  } while (profiles.length < totalCount);

  return profiles;
}

const AdminLegacyTrialCleanup = () => {
  const [profiles, setProfiles] = useState<LegacyTrialProfile[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [scopeCount, setScopeCount] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [result, setResult] = useState<CleanupResult | null>(null);
  const [history, setHistory] = useState<CleanupHistoryRun[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [selectionDiscrepancies, setSelectionDiscrepancies] = useState<SelectionDiscrepancies>({
    removedIds: [],
    changedIds: [],
    changedProfiles: [],
  });
  const [discrepancyAcknowledged, setDiscrepancyAcknowledged] = useState(false);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("all");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState("all");
  const [expirationFilter, setExpirationFilter] = useState<ExpirationFilter>("all");
  const [profileIdSearch, setProfileIdSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const previewRequestId = useRef(0);
  const selectedIdsRef = useRef(selectedIds);
  const selectedSnapshotsRef = useRef(new Map<string, LegacyTrialProfile>());

  const PAGE_SIZE = 50;

  selectedIdsRef.current = selectedIds;

  const loadPreview = useCallback(async (pageOverride?: number) => {
    const requestId = ++previewRequestId.current;
    setLoading(true);
    setError(null);
    const page = pageOverride ?? currentPage;
    const selectedIdsAtRequest = Array.from(selectedIdsRef.current);
    const selectedSnapshotsAtRequest = new Map(selectedSnapshotsRef.current);
    try {
      const previewRequest = invokeApi("admin/legacy-trial-migration", {
        action: "preview",
        page,
        page_size: PAGE_SIZE,
        profile_id_search: profileIdSearch.trim(),
        payment_status: paymentStatusFilter,
        payment_method: paymentMethodFilter,
        expiration_filter: expirationFilter,
      });
      const selectedProfilesRequest = selectedIdsAtRequest.length
        ? loadSelectedProfiles(selectedIdsAtRequest).then((profiles) => ({
            data: { profiles },
            error: null,
          }))
        : Promise.resolve({ data: { profiles: [] }, error: null });
      const [{ data, error: requestError }, selectedProfilesResponse] = await Promise.all([
        previewRequest,
        selectedProfilesRequest,
      ]);
      if (requestError) throw requestError;
      if (requestId !== previewRequestId.current) return;
      const nextProfiles = ((data?.profiles ?? []) as LegacyTrialProfile[]).slice(0, PAGE_SIZE);
      setProfiles(nextProfiles);
      setTotalCount(Number(data?.total_count ?? data?.count ?? data?.profiles?.length ?? 0));
      setScopeCount(Number(data?.scope_count ?? data?.total_count ?? data?.count ?? data?.profiles?.length ?? 0));

      if (selectedIdsAtRequest.length) {
        if (selectedProfilesResponse.error) throw selectedProfilesResponse.error;
        const refreshedSelectedProfiles = (selectedProfilesResponse.data?.profiles ?? []) as LegacyTrialProfile[];
        const refreshedById = new Map(refreshedSelectedProfiles.map((profile) => [profile.id, profile]));
        const removedIds: string[] = [];
        const changedIds: string[] = [];
        const changedProfiles: ChangedProfileReview[] = [];
        selectedIdsAtRequest.forEach((profileId) => {
          const previousProfile = selectedSnapshotsAtRequest.get(profileId);
          const refreshedProfile = refreshedById.get(profileId);
          if (!refreshedProfile) {
            removedIds.push(profileId);
          } else if (previousProfile) {
            const fields = changedEntitlementFields(previousProfile, refreshedProfile);
            if (fields.length) {
              changedIds.push(profileId);
              changedProfiles.push({ id: profileId, fields });
            }
          }
        });
        setSelectionDiscrepancies({ removedIds, changedIds, changedProfiles });
        setDiscrepancyAcknowledged(false);
      } else {
        setSelectionDiscrepancies({ removedIds: [], changedIds: [], changedProfiles: [] });
        setDiscrepancyAcknowledged(false);
      }
    } catch (requestError: any) {
      if (requestId !== previewRequestId.current) return;
      const message = requestError?.message || "לא ניתן לטעון את מועמדי ניקוי חשבונות הניסיון";
      setError(message);
    } finally {
      if (requestId === previewRequestId.current) setLoading(false);
    }
  }, [
    currentPage,
    expirationFilter,
    paymentMethodFilter,
    paymentStatusFilter,
    profileIdSearch,
  ]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const { data, error: requestError } = await invokeApi("admin/legacy-trial-migration", {
        action: "history",
      });
      if (requestError) throw requestError;
      const runs = Array.isArray(data?.runs) ? data.runs : [];
      setHistory(
        runs.map((run: any) => ({
          id: typeof run?.id === "string" ? run.id : null,
          profileIds: Array.isArray(run?.profile_ids) ? run.profile_ids : [],
          changedProfileIds: Array.isArray(run?.changed_profile_ids) ? run.changed_profile_ids : [],
          changedCount: Number(run?.changed_count ?? 0),
          executedAt: typeof run?.executed_at === "string" ? run.executed_at : "",
        })),
      );
    } catch (requestError: any) {
      setHistoryError(requestError?.message || "לא ניתן לטעון את היסטוריית הניקויים");
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPreview();
    void loadHistory();
  }, [loadHistory, loadPreview]);

  const pageCount = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const activePage = Math.min(currentPage, pageCount);
  const visibleProfiles = profiles;
  const orderedSelectedIds = Array.from(selectedIds);
  const allVisibleSelected =
    visibleProfiles.length > 0 && visibleProfiles.every((profile) => selectedIds.has(profile.id));

  const toggleProfile = (profileId: string) => {
    const profile = visibleProfiles.find((candidate) => candidate.id === profileId);
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(profileId)) {
        next.delete(profileId);
        selectedSnapshotsRef.current.delete(profileId);
        setSelectionDiscrepancies((discrepancies) => ({
          removedIds: discrepancies.removedIds.filter((id) => id !== profileId),
          changedIds: discrepancies.changedIds.filter((id) => id !== profileId),
          changedProfiles: discrepancies.changedProfiles.filter(({ id }) => id !== profileId),
        }));
      } else {
        next.add(profileId);
        if (profile) selectedSnapshotsRef.current.set(profileId, profile);
      }
      return next;
    });
  };

  const toggleAll = () => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) {
        visibleProfiles.forEach((profile) => {
          next.delete(profile.id);
          selectedSnapshotsRef.current.delete(profile.id);
        });
      } else {
        visibleProfiles.forEach((profile) => {
          next.add(profile.id);
          selectedSnapshotsRef.current.set(profile.id, profile);
        });
      }
      return next;
    });
    if (allVisibleSelected) {
      const visibleIds = new Set(visibleProfiles.map((profile) => profile.id));
      setSelectionDiscrepancies((discrepancies) => ({
        removedIds: discrepancies.removedIds.filter((id) => !visibleIds.has(id)),
        changedIds: discrepancies.changedIds.filter((id) => !visibleIds.has(id)),
        changedProfiles: discrepancies.changedProfiles.filter(({ id }) => !visibleIds.has(id)),
      }));
    }
  };

  const executeCleanup = async () => {
    if (!orderedSelectedIds.length) return;
    const hasSelectionDiscrepancies =
      selectionDiscrepancies.removedIds.length > 0 || selectionDiscrepancies.changedIds.length > 0;
    if (hasSelectionDiscrepancies && !discrepancyAcknowledged) {
      showError("יש לאשר שבדקתם את הפרופילים שהשתנו לפני ביצוע הניקוי");
      return;
    }

    setExecuting(true);
    try {
      const { data, error: requestError } = await invokeApi("admin/legacy-trial-migration", {
        action: "execute",
        profile_ids: orderedSelectedIds,
      });
      if (requestError) throw requestError;

      const cleanupResult: CleanupResult = {
        profileIds: (data?.profile_ids ?? orderedSelectedIds) as string[],
        changedProfileIds: (data?.changed_profile_ids ?? []) as string[],
        changedCount: Number(data?.changed_count ?? 0),
        executedAt: typeof data?.executed_at === "string" ? data.executed_at : new Date().toISOString(),
      };
      setResult(cleanupResult);
      setSelectedIds(new Set());
      selectedSnapshotsRef.current.clear();
      setSelectionDiscrepancies({ removedIds: [], changedIds: [], changedProfiles: [] });
      setDiscrepancyAcknowledged(false);
      setConfirmOpen(false);
      setCurrentPage(1);
      showSuccess(`הניקוי הושלם עבור ${cleanupResult.changedCount} חשבונות`);
      await loadPreview(1);
      await loadHistory();
    } catch (requestError: any) {
      showError(requestError?.message || "ניקוי חשבונות הניסיון נכשל");
    } finally {
      setExecuting(false);
    }
  };

  const exportReviewList = async () => {
    setExporting(true);
    try {
      const exportProfiles: LegacyTrialProfile[] = [];
      let page = 1;
      let exportTotal = 0;
      do {
        const { data, error: requestError } = await invokeApi("admin/legacy-trial-migration", {
          action: "preview",
          page,
          page_size: 500,
          profile_id_search: "",
          payment_status: "all",
          payment_method: "all",
          expiration_filter: "all",
        });
        if (requestError) throw requestError;
        const pageProfiles = (data?.profiles ?? []) as LegacyTrialProfile[];
        exportProfiles.push(...pageProfiles);
        exportTotal = Number(data?.total_count ?? data?.count ?? exportProfiles.length);
        page += 1;
        if (pageProfiles.length === 0) break;
      } while (exportProfiles.length < exportTotal);
      downloadCsv("legacy-trial-review.csv", buildLegacyTrialReviewCsv(exportProfiles));
    } catch (requestError: any) {
      showError(requestError?.message || "לא ניתן לייצא את רשימת הבדיקה");
    } finally {
      setExporting(false);
    }
  };

  const exportCleanupResult = () => {
    if (!result) return;
    downloadCsv("legacy-trial-cleanup-result.csv", buildLegacyTrialCleanupResultCsv(result));
  };

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold text-slate-900">ניקוי חשבונות ניסיון ישנים</h1>
          </div>
          <p className="mt-1 max-w-3xl text-sm text-slate-500">
            סקירה ידנית של פרופילים מתקופת הניסיון לפני הפיכתם לחשבון חינמי קבוע. הפעולה אינה מוחקת נתונים קליניים.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-10 shrink-0 gap-2"
            onClick={exportReviewList}
            disabled={loading || exporting || scopeCount === 0 || executing}
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {exporting ? "מייצא..." : "ייצוא רשימת הבדיקה"}
          </Button>
          <Button
            variant="outline"
            className="h-10 shrink-0 gap-2"
            onClick={() => void loadPreview()}
            disabled={loading || executing}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            רענן תצוגה
          </Button>
        </div>
      </div>

      <Card className="border-amber-200 bg-amber-50/70">
        <CardContent className="flex items-start gap-3 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <p>
            התצוגה לקריאה בלבד עד לבחירה מפורשת. רק המזהים שתבחרו ושתאשרו בחלון הבא יישלחו לביצוע.
          </p>
        </CardContent>
      </Card>

      {selectionDiscrepancies.removedIds.length || selectionDiscrepancies.changedIds.length ? (
        <Card role="alert" className="border-orange-300 bg-orange-50">
          <CardContent className="space-y-2 p-4 text-sm text-orange-950">
            <p className="font-semibold">הבחירה נשמרה, אבל חלק מהפרופילים השתנו מאז הבחירה</p>
            <p>
              רענון התצוגה לא מחק את הבחירה. בדקו את הפרטים בחלון האישור לפני שתשלחו את הרשימה לביצוע.
            </p>
            {selectionDiscrepancies.changedIds.length ? (
              <p>
                <strong>פרופילים שהשתנו:</strong>{" "}
                <span dir="ltr" className="font-mono">
                  {selectionDiscrepancies.changedIds.join(", ")}
                </span>
              </p>
            ) : null}
            {selectionDiscrepancies.removedIds.length ? (
              <p>
                <strong>פרופילים שלא נמצאו לאחר הרענון:</strong>{" "}
                <span dir="ltr" className="font-mono">
                  {selectionDiscrepancies.removedIds.join(", ")}
                </span>
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card className="border-slate-200">
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <History className="h-5 w-5 text-primary" />
              היסטוריית ביצועי הניקוי
            </CardTitle>
            <p className="mt-1 text-xs text-slate-500">
              ריצות קודמות נשמרות בשרת וזמינות גם לאחר רענון או חזרה למסך.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="h-9 shrink-0 gap-2"
            onClick={() => void loadHistory()}
            disabled={historyLoading || executing}
          >
            <RefreshCw className={`h-4 w-4 ${historyLoading ? "animate-spin" : ""}`} />
            רענן היסטוריה
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {historyLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
            </div>
          ) : historyError ? (
            <div className="p-4">
              <AdminDataError message={historyError} onRetry={() => void loadHistory()} />
            </div>
          ) : history.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              עדיין לא נשמרו ריצות ניקוי.
            </div>
          ) : (
            <div className="space-y-4 p-4">
              {history.map((run, index) => (
                <div
                  key={run.id ?? `${run.executedAt}-${index}`}
                  className="rounded-lg border border-slate-200 bg-slate-50/60 p-4"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="font-semibold text-slate-900">ריצה {history.length - index}</p>
                      <p dir="ltr" className="mt-0.5 text-xs text-slate-500">
                        {formatDateTime(run.executedAt)}
                      </p>
                    </div>
                    <Badge variant="secondary">
                      {run.changedCount} שינויים מתוך {run.profileIds.length} מזהים
                    </Badge>
                  </div>
                  <div className="mt-4 grid gap-4 text-sm lg:grid-cols-2">
                    <div>
                      <p className="mb-2 font-semibold text-slate-700">מזהים שנשלחו לביצוע</p>
                      <div className="flex flex-wrap gap-2">
                        {run.profileIds.length ? (
                          run.profileIds.map((profileId) => (
                            <Badge key={profileId} variant="outline" className="font-mono text-xs">
                              {profileId}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </div>
                    </div>
                    <div>
                      <p className="mb-2 font-semibold text-slate-700">מזהים ששונו</p>
                      <div className="flex flex-wrap gap-2">
                        {run.changedProfileIds.length ? (
                          run.changedProfileIds.map((profileId) => (
                            <Badge key={profileId} variant="outline" className="border-emerald-300 font-mono text-xs text-emerald-900">
                              {profileId}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-slate-500">לא נמצאו שינויים בפועל.</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {result ? (
        <Card className="border-emerald-200 bg-emerald-50/70">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-emerald-900">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              תוצאת הניקוי
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-emerald-950">
            <p>
              התקבלו <strong>{result.changedCount}</strong> פרופילים ששונו מתוך{" "}
              <strong>{result.profileIds.length}</strong> מזהים שנשלחו לביצוע.
            </p>
            <div className="rounded-md border border-emerald-200 bg-white/70 px-3 py-2">
              <p className="font-semibold">זמן ביצוע</p>
              <p dir="ltr" className="mt-0.5 text-emerald-800">
                {formatDateTime(result.executedAt)}
              </p>
            </div>
            <div>
              <p className="mb-2 font-semibold">מזהים ששונו</p>
              {result.changedProfileIds.length ? (
                <div className="flex flex-wrap gap-2">
                  {result.changedProfileIds.map((profileId) => (
                    <Badge key={profileId} variant="outline" className="border-emerald-300 bg-white font-mono text-emerald-900">
                      {profileId}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-emerald-800">לא נמצאו שינויים בפועל.</p>
              )}
            </div>
            <Button
              variant="outline"
              className="gap-2 border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-50"
              onClick={exportCleanupResult}
            >
              <Download className="h-4 w-4" />
              ייצוא תוצאת הניקוי
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Card className="border-none">
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base font-bold">מועמדים לבדיקה</CardTitle>
            <p className="mt-1 text-xs text-slate-500">
              {totalCount > PAGE_SIZE
                ? `מציגים ${Math.min((activePage - 1) * PAGE_SIZE + 1, totalCount)}–${Math.min(
                    activePage * PAGE_SIZE,
                    totalCount,
                  )} מתוך ${totalCount} פרופילים מסוננים (${scopeCount} בסך הכול).`
                : `${totalCount} מתוך ${scopeCount} פרופילים מוצגים.`}{" "}
              בחרו רק פרופילים שאכן יש לנקות.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{orderedSelectedIds.length} נבחרו</Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={toggleAll}
              disabled={loading || visibleProfiles.length === 0 || executing}
            >
                {allVisibleSelected ? "נקה בחירת העמוד" : "בחר הכול בעמוד"}
            </Button>
            <Button
              size="sm"
              className="gap-2"
              onClick={() => setConfirmOpen(true)}
              disabled={orderedSelectedIds.length === 0 || executing}
            >
              <Trash2 className="h-4 w-4" />
              המשך לניקוי ({orderedSelectedIds.length})
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {!error && scopeCount > 0 ? (
            <div className="grid gap-3 border-b border-slate-100 bg-slate-50/70 p-4 sm:grid-cols-4">
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                חיפוש לפי מזהה פרופיל
                <div className="relative">
                  <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    aria-label="חיפוש לפי מזהה פרופיל"
                    placeholder="הקלידו מזהה פרופיל..."
                    value={profileIdSearch}
                    onChange={(event) => {
                      setProfileIdSearch(event.target.value);
                      setCurrentPage(1);
                    }}
                    disabled={executing}
                    className="h-10 w-full rounded-md border border-slate-200 bg-white py-2 pr-9 pl-3 text-sm font-normal outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                סינון לפי סטטוס תשלום
                <select
                  aria-label="סינון לפי סטטוס תשלום"
                  value={paymentStatusFilter}
                  onChange={(event) => {
                    setPaymentStatusFilter(event.target.value);
                    setCurrentPage(1);
                  }}
                  disabled={executing}
                  className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-normal outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                >
                  <option value="all">כל סטטוסי התשלום</option>
                  {paymentStatusOptions.map((status) => (
                    <option key={status} value={status}>
                      {labelFor(paymentStatusLabels, status === "__none__" ? null : status)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                סינון לפי אמצעי תשלום
                <select
                  aria-label="סינון לפי אמצעי תשלום"
                  value={paymentMethodFilter}
                  onChange={(event) => {
                    setPaymentMethodFilter(event.target.value);
                    setCurrentPage(1);
                  }}
                  disabled={executing}
                  className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-normal outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                >
                  <option value="all">כל אמצעי התשלום</option>
                  {paymentMethodOptions.map((method) => (
                    <option key={method} value={method}>
                      {method === "__none__" ? "לא צוין" : method}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                סינון לפי תוקף
                <select
                  aria-label="סינון לפי תוקף"
                  value={expirationFilter}
                  onChange={(event) => {
                    setExpirationFilter(event.target.value as ExpirationFilter);
                    setCurrentPage(1);
                  }}
                  disabled={executing}
                  className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-normal outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                >
                  {Object.entries(expirationFilterLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
            </div>
          ) : error ? (
            <AdminDataError message={error} onRetry={() => void loadPreview()} />
          ) : scopeCount === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">
              לא נמצאו כרגע חשבונות ניסיון לבדיקה.
            </div>
          ) : totalCount === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">
              אין פרופילים התואמים לחיפוש ולמסננים שנבחרו.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12 text-right">
                      <input
                        type="checkbox"
                        aria-label="בחר את כל הפרופילים בעמוד הנוכחי"
                        checked={allVisibleSelected}
                        onChange={toggleAll}
                        disabled={executing || visibleProfiles.length === 0}
                        className="h-4 w-4 rounded border-slate-300 accent-primary"
                      />
                    </TableHead>
                    <TableHead className="min-w-64 text-right">מזהה פרופיל</TableHead>
                    <TableHead className="text-right">סטטוס מנוי</TableHead>
                    <TableHead className="text-right">תוקף עד</TableHead>
                    <TableHead className="text-right">אמצעי תשלום</TableHead>
                    <TableHead className="text-right">סטטוס תשלום</TableHead>
                    <TableHead className="min-w-52 text-right">הערות תשלום</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleProfiles.map((profile) => (
                    <TableRow key={profile.id} data-state={selectedIds.has(profile.id) ? "selected" : undefined}>
                      <TableCell>
                        <input
                          type="checkbox"
                          aria-label={`בחר פרופיל ${profile.id}`}
                          checked={selectedIds.has(profile.id)}
                          onChange={() => toggleProfile(profile.id)}
                          disabled={executing}
                          className="h-4 w-4 rounded border-slate-300 accent-primary"
                        />
                      </TableCell>
                      <TableCell className="font-mono text-xs text-slate-700">{profile.id}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{labelFor(subscriptionStatusLabels, profile.subscription_status)}</Badge>
                      </TableCell>
                      <TableCell>{formatDate(profile.subscription_expires_at)}</TableCell>
                      <TableCell>{profile.payment_method || "—"}</TableCell>
                      <TableCell>{labelFor(paymentStatusLabels, profile.payment_status)}</TableCell>
                      <TableCell className="max-w-xs whitespace-normal text-sm">{profile.payment_notes || "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {pageCount > 1 ? (
                <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    עמוד {activePage} מתוך {pageCount}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                      disabled={activePage === 1 || executing}
                      aria-label="לעמוד הקודם"
                    >
                      הקודם
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))}
                      disabled={activePage === pageCount || executing}
                      aria-label="לעמוד הבא"
                    >
                      הבא
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!executing) {
            setConfirmOpen(open);
            if (!open) setDiscrepancyAcknowledged(false);
          }
        }}
      >
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>אישור ניקוי חשבונות ניסיון</AlertDialogTitle>
            <AlertDialogDescription className="text-right">
              הפעולה תהפוך את הפרופילים שנבחרו לחשבונות חינמיים קבועים. ודאו שהטווח המדויק נכון לפני הביצוע.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="mb-2 text-sm font-semibold text-slate-800">
              {orderedSelectedIds.length} מזהים יישלחו לביצוע:
            </p>
            <div className="max-h-48 overflow-y-auto rounded border border-slate-200 bg-white p-2" dir="ltr">
              {orderedSelectedIds.map((profileId) => (
                <code key={profileId} className="block break-all py-0.5 text-xs text-slate-700">
                  {profileId}
                </code>
              ))}
            </div>
          </div>
          {selectionDiscrepancies.removedIds.length || selectionDiscrepancies.changedIds.length ? (
            <div role="alert" className="space-y-3 rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-orange-950">
              <p className="font-semibold">נדרשת בדיקה נוספת לפני הביצוע</p>
              {selectionDiscrepancies.changedProfiles.length ? (
                <div className="space-y-2">
                  <p className="font-semibold">פרופילים שהשתנו מאז הבחירה:</p>
                  {selectionDiscrepancies.changedProfiles.map((profile) => (
                    <div key={profile.id} className="rounded-md border border-orange-200 bg-white/70 p-2">
                      <p dir="ltr" className="font-mono text-xs font-semibold text-slate-800">
                        {profile.id}
                      </p>
                      <div className="mt-2 overflow-x-auto rounded border border-slate-200 bg-white">
                        <table className="w-full min-w-[30rem] text-right text-xs">
                          <thead className="bg-slate-50 text-slate-600">
                            <tr>
                              <th className="px-2 py-1.5 font-semibold">שדה</th>
                              <th className="px-2 py-1.5 font-semibold">לפני הבחירה</th>
                              <th className="px-2 py-1.5 font-semibold">אחרי הרענון</th>
                            </tr>
                          </thead>
                          <tbody>
                            {profile.fields.map((field) => (
                              <tr key={field.key} className="border-t border-slate-100">
                                <td className="px-2 py-1.5 font-medium text-slate-700">{field.label}</td>
                                <td className="px-2 py-1.5 text-slate-600">{field.previousValue}</td>
                                <td className="px-2 py-1.5 font-medium text-slate-900">{field.refreshedValue}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              {selectionDiscrepancies.removedIds.length ? (
                <div className="border-t border-orange-200 pt-3">
                  <p className="font-semibold">פרופילים שלא נמצאו לאחר הרענון:</p>
                  <p className="mt-1">
                    <span dir="ltr" className="font-mono">
                      {selectionDiscrepancies.removedIds.join(", ")}
                    </span>
                  </p>
                </div>
              ) : null}
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  aria-label="אישור בדיקת פרופילים שהשתנו"
                  checked={discrepancyAcknowledged}
                  onChange={(event) => setDiscrepancyAcknowledged(event.target.checked)}
                  disabled={executing}
                  className="mt-0.5 h-4 w-4 rounded border-orange-400 accent-primary"
                />
                <span>בדקתי את הפרופילים שהשתנו או שלא נמצאו ואני מאשר/ת להמשיך עם כל המזהים שנבחרו.</span>
              </label>
            </div>
          ) : null}
          <AlertDialogFooter className="flex-row-reverse gap-2">
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void executeCleanup();
              }}
              disabled={
                executing ||
                ((selectionDiscrepancies.removedIds.length > 0 || selectionDiscrepancies.changedIds.length > 0) &&
                  !discrepancyAcknowledged)
              }
              className="gap-2 bg-red-600 hover:bg-red-700"
            >
              {executing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              {executing ? "מבצע ניקוי..." : "אשר ובצע ניקוי"}
            </AlertDialogAction>
            <AlertDialogCancel disabled={executing}>ביטול</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AdminLegacyTrialCleanup;