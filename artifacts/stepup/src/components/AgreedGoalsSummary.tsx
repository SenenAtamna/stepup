import React from "react";
import { ClipboardList, Target } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { shortenSuccessIndicator, type AgreedGoal } from "@/lib/agreed-goals";
import type { GoalStatus } from "@/lib/goal-progress";
import { GOAL_STATUS_LABELS } from "@/lib/session-loop";

type Props = {
  goals: readonly AgreedGoal[];
  loading?: boolean;
  unavailable?: boolean;
  privateMode?: boolean;
  goalStatuses?: Record<string, GoalStatus>;
  onQuickRecordGoal?: (goal: AgreedGoal) => void;
};

export function AgreedGoalsSummary({
  goals,
  loading = false,
  unavailable = false,
  privateMode = false,
  goalStatuses = {},
  onQuickRecordGoal,
}: Props) {
  return (
    <Card
      className="overflow-hidden border border-blue-200 bg-gradient-to-br from-blue-50 via-white to-sky-50 shadow-sm"
      dir="rtl"
      data-testid="agreed-goals-summary"
    >
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base text-slate-900 md:text-lg">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
            <Target className="h-5 w-5" />
          </span>
          המטרות המוסכמות לתקופה הנוכחית
        </CardTitle>
        <p className="text-xs leading-5 text-slate-600 md:text-sm">
          מטרות שנשמרו בתוכנית המאושרת, לשימוש במפגשים ובתצפיות.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? (
          <div className="space-y-2" aria-label="טוען מטרות מוסכמות">
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
        ) : unavailable ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            לא ניתן לטעון כרגע את המטרות המאושרות.
          </p>
        ) : goals.length === 0 ? (
          <p className="rounded-xl border border-dashed border-blue-200 bg-white/80 p-3 text-sm text-slate-600">
            עדיין לא נשמרו מטרות מאושרות לתקופה הנוכחית.
          </p>
        ) : (
          <div className="grid gap-2 md:grid-cols-2">
            {goals.map((goal) => (
              <article
                key={goal.id}
                className="min-w-0 rounded-xl border border-blue-100 bg-white p-3 shadow-sm"
                data-testid={`agreed-goal-${goal.id}`}
              >
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {goal.profession && (
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                      {goal.profession}
                    </span>
                  )}
                  {goal.environment && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                      {goal.environment}
                    </span>
                  )}
                  {goal.sourceLabel && !privateMode && (
                    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] text-sky-800">
                      {goal.sourceLabel}
                    </span>
                  )}
                </div>
                <p className="min-w-0 break-words text-sm font-semibold leading-6 text-slate-900 [overflow-wrap:anywhere]">{goal.description}</p>
                {goal.successIndicator && (
                  <p className="mt-1 text-xs leading-5 text-slate-600">
                    <span className="font-semibold">מדד הצלחה: </span>
                    {shortenSuccessIndicator(goal.successIndicator)}
                  </p>
                )}
                <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
                  {(() => {
                    const status = goalStatuses[goal.id] || "not_started";
                    return (
                      <span className={`inline-flex min-h-11 items-center rounded-full px-3 py-1 text-[11px] font-semibold ${
                        status === "achieved"
                          ? "bg-emerald-100 text-emerald-800"
                          : status === "in_progress"
                            ? "bg-blue-100 text-blue-800"
                            : "bg-amber-100 text-amber-800"
                      }`}>
                        {status === "not_started" ? "טרם החל" : GOAL_STATUS_LABELS[status]}
                      </span>
                    );
                  })()}
                  {onQuickRecordGoal && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11 min-w-[9rem] flex-1 gap-2 rounded-xl border-blue-200 px-3 text-blue-800 hover:bg-blue-50"
                      onClick={() => onQuickRecordGoal(goal)}
                      aria-label={`תעד תרגול: ${goal.description}`}
                      data-testid={`button-quick-record-goal-${goal.id}`}
                    >
                      <ClipboardList className="h-4 w-4 shrink-0" />
                      + תעד תרגול
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
