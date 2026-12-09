import React from "react";
import { Activity } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AgreedGoal } from "@/lib/agreed-goals";
import {
  buildGoalProgressHistory,
  GOAL_STATUS_LABELS,
  type AdaptiveGoalSessionEvidence,
  type SessionGoalStatus,
} from "@/lib/session-loop";

type SessionLike = {
  id?: string;
  date?: string;
  session_date?: string;
  createdAt?: string;
  created_at?: string;
  observations?: string;
  formData?: Record<string, unknown>;
  form_data?: Record<string, unknown>;
};

type Props = {
  goals: readonly AgreedGoal[];
  sessions: readonly SessionLike[];
  mode: "private" | "organization";
  adaptiveSteps?: readonly AdaptiveGoalSessionEvidence[];
  adaptiveLoading?: boolean;
  adaptiveUnavailable?: boolean;
};

const statusStyles = {
  not_started: "bg-slate-100 text-slate-700",
  in_progress: "bg-blue-100 text-blue-800",
  achieved: "bg-emerald-100 text-emerald-800",
  needs_practice: "bg-amber-100 text-amber-900",
} as const;

const sessionStatusLabels: Record<SessionGoalStatus, string> = {
  ...GOAL_STATUS_LABELS,
  needs_practice: "נדרש תרגול נוסף",
};

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "תאריך לא זמין"
    : new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

export function GoalSessionProgress({
  goals,
  sessions,
  mode,
  adaptiveSteps = [],
  adaptiveLoading = false,
  adaptiveUnavailable = false,
}: Props) {
  const history = buildGoalProgressHistory(goals, sessions, mode, adaptiveSteps);
  const trackedGoals = goals.filter((goal) => history[goal.id]?.length);

  return (
    <Card dir="rtl" className="border-blue-100 shadow-sm" data-testid="goal-session-progress">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base text-slate-900">
          <Activity className="h-5 w-5 text-blue-700" />
          התקדמות לפי מטרות לאורך המפגשים
        </CardTitle>
        <p className="text-xs leading-5 text-slate-500">
          המעקב מבוסס על הסטטוסים שנשמרו בכל מפגש, בלי לשנות את התוכנית המאושרת.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {adaptiveUnavailable && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900" role="status" data-testid="adaptive-goal-history-unavailable">
            לא ניתן לטעון כרגע את תיעוד הרצף האדפטיבי; ההיסטוריה עשויה להיות חלקית.
          </p>
        )}
        {adaptiveLoading && (
          <p className="text-xs text-slate-500" role="status" data-testid="adaptive-goal-history-loading">
            טוען תיעוד של רצפים אדפטיביים…
          </p>
        )}
        {trackedGoals.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
            עדיין לא נשמר סטטוס מטרה מתוך מפגש.
          </p>
        ) : trackedGoals.map((goal) => (
          <article
            key={goal.id}
            className="rounded-xl border border-slate-100 bg-white p-3"
            data-testid={`goal-history-${goal.id}`}
          >
            <p className="text-sm font-semibold leading-6 text-slate-900">{goal.description}</p>
            <ol className="mt-2 space-y-2">
              {[...history[goal.id]].reverse().slice(0, 5).map((event) => (
                <li key={`${goal.id}-${event.sessionId}`} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <time className="text-slate-500">{formatDate(event.date)}</time>
                  <span className={`rounded-full px-2.5 py-1 font-semibold ${statusStyles[event.status]}`}>
                    {sessionStatusLabels[event.status]}
                  </span>
                  {event.actualSupportLevel && (
                    <span className="text-slate-500">
                      {event.actualSupportLevel === "full"
                        ? "תיווך מלא"
                        : event.actualSupportLevel === "partial"
                          ? "תיווך חלקי"
                          : "עצמאות"}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </article>
        ))}
      </CardContent>
    </Card>
  );
}
