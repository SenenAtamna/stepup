import type { Child } from "@/lib/models";

export type GettingStartedStepId = "patient" | "goal" | "session" | "reminder";

export interface GettingStartedStep {
  id: GettingStartedStepId;
  complete: boolean;
  childId?: string;
}

export interface GettingStartedSession {
  id?: string | null;
  child_id?: string | null;
  created_at?: string | null;
}

export interface GettingStartedCalendarEvent {
  date?: string | null;
}

function hasText(value: string | null | undefined): boolean {
  return Boolean(value?.trim());
}

function hasTreatmentGoal(child: Child): boolean {
  return Array.isArray(child.yearlyGoals)
    && child.yearlyGoals.some((goal) => hasText(goal?.description));
}

/** Keep onboarding progress grounded in saved child, goal, session, and calendar records. */
export function getGettingStartedSteps(
  children: readonly Child[],
  sessions: readonly GettingStartedSession[] = [],
  calendarEvents: readonly GettingStartedCalendarEvent[] = [],
  now = new Date(),
): GettingStartedStep[] {
  const goalChild = children.find(hasTreatmentGoal) ?? children[0];
  const childWithGoal = children.find(hasTreatmentGoal) ?? goalChild;
  const hasUpcomingCalendarEvent = calendarEvents.some((event) => {
    const date = event.date ? new Date(event.date).getTime() : Number.NaN;
    return Number.isFinite(date) && date >= now.getTime();
  });

  return [
    {
      id: "patient",
      complete: children.length > 0,
      childId: children[0]?.id,
    },
    {
      id: "goal",
      complete: children.some(hasTreatmentGoal),
      childId: goalChild?.id,
    },
    {
      id: "session",
      complete: sessions.some((session) => Boolean(session.id || session.created_at)),
      childId: childWithGoal?.id,
    },
    {
      id: "reminder",
      complete: hasUpcomingCalendarEvent,
      childId: children[0]?.id,
    },
  ];
}

/**
 * Returns only a duration, never the user, child, or session record itself.
 */
export function getMinutesToFirstSession(
  registeredAt: string | null | undefined,
  firstSessionCreatedAt: string | null | undefined,
): number | null {
  if (!registeredAt || !firstSessionCreatedAt) return null;
  const start = new Date(registeredAt).getTime();
  const end = new Date(firstSessionCreatedAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.floor((end - start) / 60_000);
}
