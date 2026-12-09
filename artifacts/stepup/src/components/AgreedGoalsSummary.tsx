import React, { useState } from "react";
import { ClipboardList, Target } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { shortenSuccessIndicator, type AgreedGoal } from "@/lib/agreed-goals";
import type { SessionGoalStatus } from "@/lib/session-loop";
import { formatAppDate } from "@/lib/utils";
import { getProfessionLabel } from "@/utils/profession-form-config";

type Props = {
  goals: readonly AgreedGoal[];
  loading?: boolean;
  unavailable?: boolean;
  privateMode?: boolean;
  goalStatuses?: Record<string, SessionGoalStatus>;
  lastPracticedAt?: Record<string, string>;
  showTeamFilter?: boolean;
  currentProfession?: string;
  teamFilterMode?: "mine" | "all";
  onTeamFilterModeChange?: (mode: "mine" | "all") => void;
  onQuickRecordGoal?: (goal: AgreedGoal) => void;
};

export function AgreedGoalsSummary({
  goals,
  loading = false,
  unavailable = false,
  privateMode = false,
  goalStatuses = {},
  lastPracticedAt = {},
  showTeamFilter = false,
  currentProfession,
  teamFilterMode,
  onTeamFilterModeChange,
  onQuickRecordGoal,
}: Props) {
  const [showAllTeamGoals, setShowAllTeamGoals] = useState(false);
  const isShowingAllTeamGoals = teamFilterMode ? teamFilterMode === "all" : showAllTeamGoals;
  const changeTeamFilter = (mode: "mine" | "all") => {
    if (onTeamFilterModeChange) onTeamFilterModeChange(mode);
    else setShowAllTeamGoals(mode === "all");
  };
  const currentProfessionLabel = currentProfession ? getProfessionLabel(currentProfession) : "";
  const visibleGoals = showTeamFilter && currentProfessionLabel && !isShowingAllTeamGoals
    ? goals.filter((goal) => goal.profession && getProfessionLabel(goal.profession) === currentProfessionLabel)
    : goals;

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
        {showTeamFilter && currentProfessionLabel && !loading && !unavailable && goals.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="סינון מטרות צוות">
            <span className="text-xs font-semibold text-slate-600">הצגה:</span>
            <Button
              type="button"
              size="sm"
              variant={isShowingAllTeamGoals ? "outline" : "default"}
              className="min-h-10 rounded-full px-4"
              aria-pressed={!isShowingAllTeamGoals}
              onClick={() => changeTeamFilter("mine")}
              data-testid="button-filter-my-agreed-goals"
            >
              המטרות שלי
            </Button>
            <Button
              type="button"
              size="sm"
              variant={isShowingAllTeamGoals ? "default" : "outline"}
              className="min-h-10 rounded-full px-4"
              aria-pressed={isShowingAllTeamGoals}
              onClick={() => changeTeamFilter("all")}
              data-testid="button-filter-all-team-goals"
            >
              כל הצוות
            </Button>
          </div>
        )}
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
        ) : visibleGoals.length === 0 ? (
          <p className="rounded-xl border border-dashed border-blue-200 bg-white/80 p-3 text-sm text-slate-600" data-testid="empty-my-agreed-goals">
            לא נמצאו מטרות למקצוע שלך. אפשר לבחור ״כל הצוות״ כדי לראות את כלל המטרות.
          </p>
        ) : (
          <div className="grid gap-2 md:grid-cols-2">
            {visibleGoals.map((goal) => (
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
                {goal.parentGoal && (
                  <p className="mt-1 break-words text-xs leading-5 text-slate-600 [overflow-wrap:anywhere]">
                    מטרה שנתית: {goal.parentGoal}
                  </p>
                )}
                {goal.successIndicator && (
                  goal.successIndicator.length > 140 ? (
                    <details className="mt-1 text-xs leading-5 text-slate-600" data-testid={`agreed-goal-indicator-${goal.id}`}>
                      <summary className="cursor-pointer break-words rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                        <span className="font-semibold">מדד הצלחה: </span>
                        {shortenSuccessIndicator(goal.successIndicator)}
                        <span className="mr-1 font-semibold text-blue-700">הצג במלואו</span>
                      </summary>
                      <p className="mt-1 whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-slate-700">
                        {goal.successIndicator}
                      </p>
                    </details>
                  ) : (
                    <p className="mt-1 text-xs leading-5 text-slate-600">
                      <span className="font-semibold">מדד הצלחה: </span>
                      {goal.successIndicator}
                    </p>
                  )
                )}
                <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
                  {(() => {
                    const status = goalStatuses[goal.id] || "not_started";
                    const statusLabel = status === "needs_practice"
                      ? "נדרש תרגול נוסף"
                      : status === "not_started"
                        ? (lastPracticedAt[goal.id] ? "טרם התחיל" : "טרם תועד")
                        : status === "in_progress"
                          ? "בתהליך"
                          : "הושג";
                    return (
                      <span className={`inline-flex min-h-11 items-center rounded-full px-3 py-1 text-[11px] font-semibold ${
                        status === "achieved"
                          ? "bg-emerald-100 text-emerald-800"
                          : status === "in_progress"
                            ? "bg-blue-100 text-blue-800"
                            : status === "needs_practice"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-slate-100 text-slate-700"
                      }`}>
                        {statusLabel}
                      </span>
                    );
                  })()}
                  <span
                    className="inline-flex min-h-9 items-center rounded-full bg-slate-50 px-3 py-1 text-[11px] text-slate-600"
                    data-testid={`text-goal-last-practiced-${goal.id}`}
                  >
                    {lastPracticedAt[goal.id]
                      ? `תורגל לאחרונה · ${formatAppDate(lastPracticedAt[goal.id])}`
                      : "טרם תועד"}
                  </span>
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
