import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { invokeApi } from "@/lib/apiClient";

type ActivationCounts = {
  registeredUsers: number;
  addedChildUsers: number;
  documentedTreatmentUsers: number;
  createdFirstPlanUsers: number;
  eligibleForSevenDayReturnUsers: number;
  returnedAfterSevenDaysUsers: number;
  medianMinutesToFirstChild: number | null;
  medianMinutesToFirstPlan: number | null;
};

type ActivationFunnelPayload = {
  counts: ActivationCounts;
  sevenDayReturnDefinition: string;
};

const EMPTY_COUNTS: ActivationCounts = {
  registeredUsers: 0,
  addedChildUsers: 0,
  documentedTreatmentUsers: 0,
  createdFirstPlanUsers: 0,
  eligibleForSevenDayReturnUsers: 0,
  returnedAfterSevenDaysUsers: 0,
  medianMinutesToFirstChild: null,
  medianMinutesToFirstPlan: null,
};

function validPayload(value: unknown): value is ActivationFunnelPayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as Partial<ActivationFunnelPayload>;
  if (!payload.counts || typeof payload.sevenDayReturnDefinition !== "string") return false;
  const countKeys = [
    "registeredUsers",
    "addedChildUsers",
    "documentedTreatmentUsers",
    "createdFirstPlanUsers",
    "eligibleForSevenDayReturnUsers",
    "returnedAfterSevenDaysUsers",
  ] as const;
  const validCounts = countKeys.every((key) => {
    const count = payload.counts?.[key];
    return Number.isInteger(count) && typeof count === "number" && count >= 0;
  });
  const validMedian = (median: number | null | undefined) =>
    median === null || (typeof median === "number" && Number.isFinite(median) && median >= 0);
  return validCounts &&
    validMedian(payload.counts.medianMinutesToFirstChild) &&
    validMedian(payload.counts.medianMinutesToFirstPlan);
}

function percent(value: number, denominator: number): string {
  if (denominator <= 0) return "—";
  return `${Math.round((value / denominator) * 100)}%`;
}

function elapsedLabel(minutes: number | null): string {
  if (minutes === null) return "עדיין אין נתונים";
  if (minutes < 60) {
    return minutes === 1 ? "דקה אחת" : `${minutes} דקות`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    if (hours === 1) return "שעה אחת";
    if (hours === 2) return "שעתיים";
    return `${hours} שעות`;
  }
  const days = Math.floor(hours / 24);
  if (days === 1) return "יום אחד";
  if (days === 2) return "יומיים";
  return `${days} ימים`;
}

export function AdminActivationFunnel() {
  const [payload, setPayload] = useState<ActivationFunnelPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchFunnel = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: requestError } = await invokeApi(
        "admin/activation-funnel",
        {},
        { method: "GET" },
      );
      if (requestError) throw requestError;
      if (!validPayload(data)) throw new Error("התקבלה תשובת משפך לא תקינה");
      setPayload(data);
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "לא ניתן לטעון את משפך ההפעלה כרגע",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchFunnel();
  }, [fetchFunnel]);

  const counts = payload?.counts ?? EMPTY_COUNTS;
  const rows = [
    { key: "registered", label: "נרשמו", count: counts.registeredUsers, denominator: counts.registeredUsers },
    { key: "child", label: "הוסיפו ילד", count: counts.addedChildUsers, denominator: counts.registeredUsers },
    { key: "session", label: "תיעדו טיפול", count: counts.documentedTreatmentUsers, denominator: counts.addedChildUsers },
    { key: "plan", label: "יצרו תוכנית או תל״א ראשונה", count: counts.createdFirstPlanUsers, denominator: counts.addedChildUsers },
    {
      key: "return",
      label: "חזרו אחרי 7 ימים",
      count: counts.returnedAfterSevenDaysUsers,
      denominator: counts.eligibleForSevenDayReturnUsers,
    },
  ];

  return (
    <Card className="border-none" data-testid="admin-activation-funnel">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base font-bold">
            <Users className="h-4 w-4 text-teal-700" aria-hidden="true" />
            משפך הפעלת משתמשים
          </CardTitle>
          <p className="mt-1 text-xs text-slate-500">
            נתונים מצטברים בלבד, ללא פרטי משתמשים או מטופלים.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void fetchFunnel()}
          disabled={loading}
        >
          <RefreshCw className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
          רענון
        </Button>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div
            className="h-32 w-full animate-pulse rounded-md bg-slate-100"
            data-testid="activation-funnel-loading"
            aria-label="טוען נתונים"
          />
        ) : error ? (
          <div className="space-y-2" role="alert">
            <p className="text-sm text-rose-700">{error}</p>
            <Button type="button" size="sm" variant="outline" onClick={() => void fetchFunnel()}>
              ניסיון חוזר
            </Button>
          </div>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-2" data-testid="activation-funnel-rows">
              {rows.map((row) => (
                <div key={row.key} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-100 bg-white p-3" data-testid={`activation-funnel-row-${row.key}`}>
                  <p className="min-w-0 text-sm font-semibold leading-5 text-slate-800">{row.label}</p>
                  <div className="shrink-0 text-left">
                    <p className="font-mono text-base font-bold tabular-nums text-slate-900">{row.count.toLocaleString("he-IL")}</p>
                    <p className="text-[11px] tabular-nums text-slate-500">{percent(row.count, row.denominator)}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2" data-testid="activation-funnel-time-to-value">
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600" data-testid="activation-funnel-time-to-child">
                חציון מההרשמה עד ילד ראשון: <strong>{elapsedLabel(counts.medianMinutesToFirstChild)}</strong>
              </p>
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600" data-testid="activation-funnel-time-to-plan">
                חציון מההרשמה עד תוכנית ראשונה: <strong>{elapsedLabel(counts.medianMinutesToFirstPlan)}</strong>
              </p>
            </div>
            <p className="mt-3 text-xs leading-5 text-slate-500" data-testid="activation-funnel-definition">
              {payload?.sevenDayReturnDefinition}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              בשלב החזרה האחוז מחושב רק מתוך מי שנרשמו לפני שבעה ימים לפחות.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
