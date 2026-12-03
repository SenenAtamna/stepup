import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { invokeApi } from "@/lib/apiClient";

type ActivationCounts = {
  registeredUsers: number;
  addedChildUsers: number;
  documentedTreatmentUsers: number;
  eligibleForSevenDayReturnUsers: number;
  returnedAfterSevenDaysUsers: number;
};

type ActivationFunnelPayload = {
  counts: ActivationCounts;
  sevenDayReturnDefinition: string;
};

const EMPTY_COUNTS: ActivationCounts = {
  registeredUsers: 0,
  addedChildUsers: 0,
  documentedTreatmentUsers: 0,
  eligibleForSevenDayReturnUsers: 0,
  returnedAfterSevenDaysUsers: 0,
};

function validPayload(value: unknown): value is ActivationFunnelPayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as Partial<ActivationFunnelPayload>;
  if (!payload.counts || typeof payload.sevenDayReturnDefinition !== "string") return false;
  return Object.values(EMPTY_COUNTS).every((_, index) => {
    const key = Object.keys(EMPTY_COUNTS)[index] as keyof ActivationCounts;
    const count = payload.counts?.[key];
    return Number.isInteger(count) && (count as number) >= 0;
  });
}

function percent(value: number, denominator: number): string {
  if (denominator <= 0) return "—";
  return `${Math.round((value / denominator) * 100)}%`;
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
            <div className="overflow-x-auto">
              <table className="w-full min-w-[440px] text-right text-sm">
                <thead>
                  <tr className="border-b text-xs text-slate-500">
                    <th scope="col" className="py-2 font-medium">שלב</th>
                    <th scope="col" className="py-2 font-medium">מספר משתמשים</th>
                    <th scope="col" className="py-2 font-medium">אחוז המרה</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.key} className="border-b last:border-0">
                      <th scope="row" className="py-2 font-semibold text-slate-800">{row.label}</th>
                      <td className="py-2 tabular-nums">{row.count.toLocaleString("he-IL")}</td>
                      <td className="py-2 tabular-nums">{percent(row.count, row.denominator)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
