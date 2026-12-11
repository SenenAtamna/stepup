import React from "react";
import { AlertCircle, ArrowUpLeft, ClipboardList, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export type UnknownMetricReviewEntry = {
  childId: string;
  childName: string;
  sessionId: string;
  sessionDate: string;
  metric: string;
  originalValue: string;
  isLocked: boolean;
};

export interface UnknownMetricReviewListProps {
  entries: UnknownMetricReviewEntry[];
  isLoading?: boolean;
  error?: unknown;
  onOpenSession: (childId: string, sessionId: string) => void;
}

const UnknownMetricReviewList = ({
  entries,
  isLoading = false,
  error,
  onOpenSession,
}: UnknownMetricReviewListProps) => {
  return (
    <Card
      dir="rtl"
      className="overflow-hidden rounded-2xl border border-[#14324a]/10 bg-white shadow-sm"
      data-testid="unknown-metric-review-list"
    >
      <CardHeader className="border-b border-[#14324a]/[0.06] bg-[#f5f9f8] px-4 py-4 sm:px-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#5fb4a8]/15 text-[#28796f]">
            <ClipboardList className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <CardTitle className="text-base font-bold text-[#14324a] sm:text-lg">
              ערכים לא מזוהים לבדיקה
            </CardTitle>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
              מוצג כאן הערך המקורי כפי שנשמר, ללא המרה לציון.
            </p>
          </div>
          {!isLoading && !error && entries.length > 0 ? (
            <span
              className="mr-auto shrink-0 rounded-full border border-[#14324a]/10 bg-white px-2.5 py-1 text-xs font-semibold tabular-nums text-[#315066]"
              data-testid="unknown-metric-review-count"
              aria-label={`${entries.length} ערכים לבדיקה`}
            >
              {entries.length}
            </span>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="p-0">
        {isLoading ? (
          <div
            className="space-y-3 p-4 sm:p-5"
            role="status"
            aria-label="טוען ערכים לבדיקה"
            data-testid="unknown-metric-review-loading"
          >
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="space-y-3 rounded-xl border border-[#14324a]/[0.07] p-4"
                aria-hidden="true"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="h-4 w-32 animate-pulse rounded-md bg-[#e9f0ef]" />
                  <div className="h-3 w-20 animate-pulse rounded-md bg-[#e9f0ef]" />
                </div>
                <div className="h-3 w-2/3 animate-pulse rounded-md bg-[#e9f0ef]" />
                <div className="h-10 w-full animate-pulse rounded-lg bg-[#e9f0ef]" />
              </div>
            ))}
            <span className="sr-only">טוען ערכים לבדיקה</span>
          </div>
        ) : error ? (
          <div
            className="flex items-start gap-3 px-4 py-6 sm:px-5"
            role="alert"
            data-testid="unknown-metric-review-error"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#a84c3b]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#713d35]">לא ניתן לטעון את הערכים לבדיקה</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                אפשר לנסות שוב מאוחר יותר.
              </p>
            </div>
          </div>
        ) : entries.length === 0 ? (
          <div
            className="flex flex-col items-center px-5 py-9 text-center"
            data-testid="unknown-metric-review-empty"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#eef6f4] text-[#4b8e84]">
              <ClipboardList className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-semibold text-[#14324a]">אין ערכים לבדיקה כרגע</p>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
              ערכים לא מזוהים יופיעו כאן עם פרטי המפגש והמקור שלהם.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#14324a]/[0.07]" data-testid="unknown-metric-review-entries">
            {entries.map((entry, index) => (
              <li
                key={`${entry.childId}-${entry.sessionId}-${entry.metric}-${index}`}
                className="px-4 py-4 transition-colors sm:px-5"
                data-testid={`unknown-metric-review-entry-${index}`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <h3
                        className="min-w-0 break-words text-sm font-bold text-[#14324a]"
                        data-testid={`unknown-metric-review-child-${index}`}
                      >
                        {entry.childName}
                      </h3>
                      <time
                        className="text-xs tabular-nums text-slate-500"
                        data-testid={`unknown-metric-review-date-${index}`}
                      >
                        {entry.sessionDate}
                      </time>
                    </div>

                    <p
                      className="mt-2 text-xs font-medium text-slate-600"
                      data-testid={`unknown-metric-review-metric-${index}`}
                    >
                      מדד: <span className="font-semibold text-[#315066]">{entry.metric}</span>
                    </p>

                    <div className="mt-2.5 rounded-lg border border-[#d9e8e5] bg-[#f5f9f8] px-3 py-2.5">
                      <p className="text-[10px] font-semibold tracking-wide text-slate-500">
                        הערך המקורי שנשמר
                      </p>
                      <p
                        dir="auto"
                        className="mt-1 whitespace-pre-wrap break-words text-sm font-semibold leading-relaxed text-[#294b58]"
                        data-testid={`unknown-metric-review-original-value-${index}`}
                      >
                        {entry.originalValue}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center sm:pt-0.5">
                    {entry.isLocked ? (
                      <span
                        className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-slate-100 px-3 text-xs font-medium text-slate-600"
                        data-testid={`unknown-metric-review-locked-${index}`}
                      >
                        <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />
                        המפגש נעול
                      </span>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-9 w-full gap-2 rounded-lg border-[#5fb4a8]/40 bg-white px-3 text-xs font-semibold text-[#236d65] hover:bg-[#eef6f4] hover:text-[#14324a] focus-visible:ring-[#5fb4a8] sm:w-auto"
                        onClick={() => onOpenSession(entry.childId, entry.sessionId)}
                        aria-label={`פתיחת המפגש של ${entry.childName} מתאריך ${entry.sessionDate}`}
                        data-testid={`button-open-unknown-metric-session-${index}`}
                      >
                        פתיחת המפגש
                        <ArrowUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
};

export default UnknownMetricReviewList;
