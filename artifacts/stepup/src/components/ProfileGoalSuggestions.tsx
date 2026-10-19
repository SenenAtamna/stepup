import React from "react";
import { Check, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { displayGoalCategory, displayGoalText } from "@/utils/goal-bank";
import type { GoalRecommendation } from "@/lib/smartContent";

type Props = {
  suggestions: GoalRecommendation[];
  loading: boolean;
  message?: string | null;
  onAdd?: (goal: GoalRecommendation) => void;
  addedDescriptions?: string[];
  testId?: string;
};

export default function ProfileGoalSuggestions({
  suggestions,
  loading,
  message,
  onAdd,
  addedDescriptions = [],
  testId = "profile-goal-suggestions",
}: Props) {
  return (
    <section
      className="space-y-3 rounded-2xl border border-violet-100 bg-violet-50/60 p-4"
      dir="rtl"
      aria-live="polite"
      data-testid={testId}
    >
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 shrink-0 text-violet-700" aria-hidden="true" />
        <h3 className="text-sm font-bold text-violet-950">עד 3 הצעות למטרות לפי הפרופיל</h3>
      </div>

      <p className="text-xs leading-5 text-violet-900">
        ההצעות נבחרו מבנק המטרות לפי המקצוע, גיל המטופל/ת והמידע שנשמר בפרופיל. יש לבדוק ולהתאים אותן לשיקול דעתך.
      </p>

      {loading && (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-white p-3 text-sm text-slate-600">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-300 border-t-violet-700" />
          בודק/ת אילו מטרות מתאימות לפרופיל...
        </p>
      )}

      {!loading && suggestions.length > 0 && (
        <div className="space-y-2">
          {suggestions.slice(0, 3).map((goal) => {
            const added = addedDescriptions.includes(goal.description);
            return (
              <div
                key={goal.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-violet-100 bg-white p-3"
                data-testid={`${testId}-item-${goal.id}`}
              >
                <div className="min-w-0 space-y-1">
                  <p className="break-words text-sm leading-6 text-slate-800">
                    {displayGoalText(goal.description)}
                  </p>
                  {goal.category && (
                    <p className="text-xs font-medium text-slate-500">
                      {displayGoalCategory(goal.category)}
                    </p>
                  )}
                  <p className="text-xs leading-5 text-violet-800">
                    <span className="font-semibold">למה הוצעה?</span>{" "}
                    {goal.fitReason?.trim()
                      || `נבדקה התאמה למקצוע, לגיל ולנתוני הפרופיל${goal.category ? `, בתחום ${displayGoalCategory(goal.category)}` : ""}.`}
                  </p>
                </div>
                {onAdd && (
                  <Button
                    type="button"
                    size="sm"
                    variant={added ? "secondary" : "outline"}
                    disabled={added}
                    onClick={() => onAdd(goal)}
                    className="h-auto min-h-8 shrink-0 gap-1 px-2 text-xs"
                    aria-label={added ? `נוספה מטרה: ${displayGoalText(goal.description)}` : `הוסף מטרה: ${displayGoalText(goal.description)}`}
                  >
                    {added ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                    {added ? "נוספה" : "הוספה"}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!loading && !suggestions.length && message && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
          {message}
        </p>
      )}

      {!loading && suggestions.length > 0 && message && (
        <p role="status" className="text-xs leading-5 text-amber-800">{message}</p>
      )}

      {onAdd && suggestions.length > 0 && (
        <p className="text-xs leading-5 text-slate-500">
          אפשר להוסיף ואז לערוך את הנוסח, או להתעלם ולבחור מטרה אחרת. ההצעות לא נשמרות עד שמירת הפרופיל.
        </p>
      )}

      {!onAdd && suggestions.length > 0 && (
        <p className="text-xs leading-5 text-slate-500">
          אלו הצעות לעיון בלבד; אפשר לבחור ולאשר מטרות במסך הכנת התל״א.
        </p>
      )}
    </section>
  );
}
