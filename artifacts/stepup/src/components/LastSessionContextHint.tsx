import React from "react";
import { History } from "lucide-react";
import type { LastSessionGoalContext } from "@/lib/session-loop";
import { SESSION_GOAL_STATUS_LABELS } from "@/lib/session-loop";

type Props = {
  context?: LastSessionGoalContext | null;
};

export function LastSessionContextHint({ context }: Props) {
  if (!context) return null;

  return (
    <div
      className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-sm text-sky-950"
      role="status"
      data-testid="last-session-context-hint"
      dir="rtl"
    >
      <History className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
      <p className="min-w-0 leading-6">
        <span className="font-semibold">המשך מאיפה שעצרנו: </span>
        {context.goalDescription}
        <span className="mr-1.5 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-sky-800">
          {context.status === "not_started" ? "טרם התחיל" : SESSION_GOAL_STATUS_LABELS[context.status]}
        </span>
      </p>
    </div>
  );
}
