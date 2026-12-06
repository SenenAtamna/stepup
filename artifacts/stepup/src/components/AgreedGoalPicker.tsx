import React from "react";
import { Check } from "lucide-react";
import { type AgreedGoal } from "@/lib/agreed-goals";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { GoalSessionStatus, GoalStatus } from "@/lib/goal-progress";
import { GOAL_STATUS_LABELS } from "@/lib/session-loop";

type Props = {
  goals: readonly AgreedGoal[];
  selectedIds: readonly string[];
  onToggle: (goalId: string) => void;
  disabled?: boolean;
  label?: string;
  showStatusControl?: boolean;
  allowNotAssessed?: boolean;
  goalStatuses?: Record<string, GoalSessionStatus>;
  onGoalStatusChange?: (goalId: string, status: GoalSessionStatus) => void;
};

export function AgreedGoalPicker({
  goals,
  selectedIds,
  onToggle,
  disabled = false,
  label = "מטרות מוסכמות שתורגלו",
  showStatusControl = false,
  allowNotAssessed = false,
  goalStatuses = {},
  onGoalStatusChange,
}: Props) {
  return (
    <section className="space-y-2" dir="rtl" data-testid="agreed-goal-picker">
      <div>
        <h3 className="text-sm font-semibold text-slate-800">{label}</h3>
        <p className="mt-0.5 text-xs leading-5 text-slate-500">
          אפשר לסמן בלחיצה אחת את המטרות שנכללו במפגש או בתצפית.
        </p>
      </div>
      {goals.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
          אין כרגע מטרות מאושרות לבחירה.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {goals.map((goal) => {
            const selected = selectedIds.includes(goal.id);
            return (
              <button
                key={goal.id}
                type="button"
                aria-pressed={selected}
                aria-label={`${selected ? "הסר סימון" : "סמן"}: ${goal.description}`}
                onClick={() => onToggle(goal.id)}
                disabled={disabled}
                data-testid={`agreed-goal-chip-${goal.id}`}
                className={`inline-flex max-w-full items-start gap-2 rounded-full border px-3 py-2 text-right text-xs leading-5 transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                  selected
                    ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                    : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50"
                }`}
              >
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                  {selected && <Check className="h-3.5 w-3.5" />}
                </span>
                <span className="min-w-0">
                  <span className="block break-words font-medium">{goal.description}</span>
                  {goal.parentGoal && (
                    <span className={`mt-0.5 block break-words text-[10px] ${selected ? "text-blue-100" : "text-slate-500"}`}>
                      מטרה שנתית: {goal.parentGoal}
                    </span>
                  )}
                  {(goal.profession || goal.environment) && (
                    <span className={`mt-0.5 block text-[10px] ${selected ? "text-blue-100" : "text-slate-500"}`}>
                      {[goal.profession, goal.environment].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {showStatusControl && selectedIds.length > 0 && (
        <div className="space-y-2 rounded-xl border border-blue-100 bg-blue-50/60 p-3" data-testid="goal-session-statuses">
          <p className="text-xs font-semibold text-slate-700">מה מצב כל מטרה שנבחרה?</p>
          {goals.filter((goal) => selectedIds.includes(goal.id)).map((goal) => (
            <div key={goal.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 flex-1 text-xs leading-5 text-slate-700">{goal.description}</span>
              <Select
                value={goalStatuses[goal.id] || "in_progress"}
                onValueChange={(value) => onGoalStatusChange?.(goal.id, value as GoalSessionStatus)}
                disabled={disabled}
              >
                <SelectTrigger className="h-9 w-[142px] rounded-lg bg-white text-xs" data-testid={`select-goal-status-${goal.id}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent dir="rtl">
                  {(Object.entries(GOAL_STATUS_LABELS) as [GoalStatus, string][]).map(([status, statusLabel]) => (
                    <SelectItem key={status} value={status} className="text-xs">{statusLabel}</SelectItem>
                  ))}
                  {allowNotAssessed && (
                    <SelectItem value="not_assessed" className="text-xs">לא הוערך במפגש</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
