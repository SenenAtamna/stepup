import React from "react";
import { ArrowLeft, Check, Circle, ClipboardCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import AddChildDialog from "@/components/AddChildDialog";
import type { Child } from "@/lib/models";
import {
  getGettingStartedSteps,
  type GettingStartedCalendarEvent,
  type GettingStartedSession,
} from "@/lib/getting-started";

type Props = {
  children: Child[];
  sessions: GettingStartedSession[];
  calendarEvents: GettingStartedCalendarEvent[];
  loading?: boolean;
  addChildDisabled?: boolean;
  onChildAdded: (childId: string) => void | Promise<void>;
  onOpenChild: (childId: string) => void;
  onOpenFirstSession: (childId: string) => void;
  onScheduleReminder: (childId: string) => void;
};

const COPY = {
  patient: {
    title: "הוספת מטופל/ת ראשון/ה",
    detail: "פותחים כרטיס בסיסי — אפשר להשלים את הפרטים בהמשך.",
    action: "הוספת מטופל/ת",
  },
  goal: {
    title: "בחירת מטרה טיפולית",
    detail: "פותחים את תיק המטופל/ת ובוחרים מטרה מתאימה.",
    action: "פתיחת התיק לבחירת מטרה",
  },
  session: {
    title: "תיעוד הטיפול הראשון",
    detail: "מתעדים מפגש קצר ומקשרים אותו למטרה שנבחרה.",
    action: "תיעוד טיפול ראשון",
  },
  reminder: {
    title: "קביעת תזכורת ביומן",
    detail: "מוסיפים מועד או תזכורת לקראת הטיפול הבא.",
    action: "קביעת תזכורת",
  },
} as const;

export default function GettingStartedChecklist({
  children,
  sessions,
  calendarEvents,
  loading = false,
  addChildDisabled = false,
  onChildAdded,
  onOpenChild,
  onOpenFirstSession,
  onScheduleReminder,
}: Props) {
  // Avoid briefly showing an empty checklist before the saved child records load.
  if (loading) return null;

  const steps = getGettingStartedSteps(children, sessions, calendarEvents);
  const completed = steps.filter((step) => step.complete).length;
  const nextStep = steps.find((step) => !step.complete);
  if (!nextStep) return null;

  const nextCopy = COPY[nextStep.id];

  return (
    <section
      dir="rtl"
      aria-labelledby="getting-started-title"
      className="overflow-hidden rounded-2xl border border-[#cfe4e1] bg-white shadow-sm"
      data-testid="getting-started-checklist"
    >
      <div className="flex items-start gap-3 bg-[#eef7f6] p-4 sm:p-5">
        <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#176b68] shadow-sm">
          <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="getting-started-title" className="text-base font-bold text-[#173f49]">
              מתחילים לעבוד
            </h2>
            <span className="text-xs font-semibold text-[#527477]" data-testid="getting-started-progress">
              {completed} מתוך {steps.length} הושלמו
            </span>
          </div>
          <p className="mt-1 text-xs leading-5 text-[#527477]">
            כמה צעדים קצרים שיעזרו להתחיל לעבוד. אפשר להשלים אותם בקצב שלך.
          </p>
          <div
            className="mt-3 h-2 overflow-hidden rounded-full bg-white"
            role="progressbar"
            aria-label="התקדמות בצעדי ההתחלה"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={completed}
          >
            <div
              className="h-full rounded-full bg-[#176b68] transition-all"
              style={{ width: `${(completed / steps.length) * 100}%` }}
            />
          </div>
        </div>
      </div>

      <ol className="divide-y divide-slate-100 px-4 sm:px-5">
        {steps.map((step, index) => {
          const copy = COPY[step.id];
          const active = step.id === nextStep.id;
          return (
            <li
              key={step.id}
              className={`flex items-start gap-3 rounded-xl py-3 ${active ? "bg-[#f3faf9] px-2" : ""}`}
              data-testid={`getting-started-step-${step.id}`}
              aria-current={active ? "step" : undefined}
            >
              <span className="mt-0.5 text-slate-300" aria-hidden="true">
                {step.complete
                  ? <Check className="h-5 w-5 rounded-full bg-emerald-100 p-0.5 text-emerald-700" />
                  : <Circle className={`h-5 w-5 ${active ? "text-[#176b68]" : ""}`} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-semibold ${step.complete ? "text-slate-500 line-through" : "text-slate-800"}`}>
                  {index + 1}. {copy.title}
                </p>
                {active ? (
                  <p className="mt-0.5 text-xs leading-5 text-slate-500">{copy.detail}</p>
                ) : null}
              </div>
              {active && step.id === "patient" && (
                <AddChildDialog
                  disabled={addChildDisabled}
                  navigateOnSuccess={false}
                  onSuccess={onChildAdded}
                  trigger={
                    <Button
                      type="button"
                      size="sm"
                      className="h-9 shrink-0 gap-1 rounded-xl bg-[#176b68] px-3 text-xs hover:bg-[#125b59]"
                      data-testid="getting-started-add-patient"
                      disabled={addChildDisabled}
                    >
                      {addChildDisabled ? "החבילה מלאה" : copy.action}
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  }
                />
              )}
              {active && step.id === "goal" && step.childId && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onOpenChild(step.childId!)}
                  className="h-9 shrink-0 gap-1 rounded-xl border-[#b9dcd8] px-3 text-xs text-[#176b68]"
                  data-testid="getting-started-open-goal"
                >
                  {copy.action}
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              )}
              {active && step.id === "session" && step.childId && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onOpenFirstSession(step.childId!)}
                  className="h-9 shrink-0 gap-1 rounded-xl border-[#b9dcd8] px-3 text-xs text-[#176b68]"
                  data-testid="getting-started-open-session"
                >
                  {copy.action}
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              )}
              {active && step.id === "reminder" && step.childId && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onScheduleReminder(step.childId!)}
                  className="h-9 shrink-0 gap-1 rounded-xl border-[#b9dcd8] px-3 text-xs text-[#176b68]"
                  data-testid="getting-started-open-reminder"
                >
                  {copy.action}
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              )}
            </li>
          );
        })}
      </ol>
      <p className="flex items-center gap-1.5 px-4 pb-4 text-[11px] text-slate-500 sm:px-5">
        <Sparkles className="h-3.5 w-3.5 text-[#176b68]" aria-hidden="true" />
        רשימת ההתחלה היא המלצה בלבד ואינה מגבילה שימוש באזורים אחרים.
      </p>
    </section>
  );
}
