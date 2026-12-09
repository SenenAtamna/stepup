import {
  parseGoalProgress,
  parseNotAssessedGoalIds,
  parseWorkedGoalIds,
  type GoalStatus,
} from "@/lib/goal-progress";
import type { AgreedGoal } from "@/lib/agreed-goals";

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  not_started: "טרם התחיל",
  in_progress: "בתהליך",
  achieved: "הושג",
};

export const SESSION_GOAL_STATUS_LABELS: Record<SessionGoalStatus, string> = {
  ...GOAL_STATUS_LABELS,
  needs_practice: "נדרש תרגול נוסף",
};

export const SESSION_CHART_METRICS = [
  {
    id: "cooperation",
    label: "שיתוף פעולה",
    options: [
      { score: 4, label: "מצוין" },
      { score: 3, label: "טוב" },
      { score: 2, label: "חלקי" },
      { score: 1, label: "נמוך" },
    ],
  },
  {
    id: "focus",
    label: "מיקוד וריכוז",
    options: [
      { score: 4, label: "גבוה" },
      { score: 3, label: "בינוני" },
      { score: 2, label: "נמוך" },
      { score: 1, label: "מוסח" },
    ],
  },
  {
    id: "progress",
    label: "התקדמות במפגש",
    options: [
      { score: 4, label: "משמעותית" },
      { score: 3, label: "מתונה" },
      { score: 2, label: "מינימלית" },
      { score: 1, label: "ללא שינוי" },
    ],
  },
] as const;

export const SESSION_SETTING_OPTIONS = [
  "טיפול פרטני בקליניקה או בחדר טיפול",
  "מסגרת חינוכית: גן או בית ספר",
  "מפגש קבוצתי",
  "הדרכת הורים או צוות",
  "טיפול מרחוק",
  "אחר",
] as const;

export function buildSessionNoteDraftContext(
  notes: string,
  goals: readonly string[],
  sessionSetting: string,
): { notes: string; goals: string[]; sessionSetting?: string } {
  const cleanSetting = sessionSetting.trim();
  return {
    notes,
    goals: goals.map((goal) => goal.trim()).filter(Boolean),
    ...(cleanSetting ? { sessionSetting: cleanSetting } : {}),
  };
}

export type SessionChartMetricId = (typeof SESSION_CHART_METRICS)[number]["id"];

export type SessionGoalProgressEvent = {
  sessionId: string;
  date: string;
  status: SessionGoalStatus;
  source?: "regular" | "adaptive";
  actualSupportLevel?: "full" | "partial" | "independent";
};

export type SessionGoalStatus = GoalStatus | "needs_practice";

export function toEditableGoalStatus(status: SessionGoalStatus | undefined): GoalStatus | undefined {
  return status === "not_started" || status === "in_progress" || status === "achieved"
    ? status
    : undefined;
}

export type AdaptiveGoalSessionEvidence = {
  id?: string;
  linkedPrivateSessionId?: string | null;
  linkedOrganizationSessionId?: string | null;
  goalId?: string | null;
  goalTitle?: string;
  outcome?: "achieved" | "in_progress" | "needs_more_practice" | null;
  actualSupportLevel?: "full" | "partial" | "independent" | null;
  sessionDate?: string;
  completedAt?: string;
  therapistNote?: string;
};

export type LastSessionGoalContext = {
  goalDescription: string;
  status: SessionGoalStatus;
  date: string;
};

type SessionLike = {
  id?: string;
  date?: string;
  session_date?: string;
  createdAt?: string;
  created_at?: string;
  observations?: string;
  note?: string;
  formData?: Record<string, unknown>;
  form_data?: Record<string, unknown>;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};

function normalizeMetricScore(statuses: readonly GoalStatus[]): number | null {
  if (!statuses.length) return null;
  const scores = statuses.map((status) => status === "achieved" ? 4 : status === "in_progress" ? 3 : 2);
  return Math.max(1, Math.min(4, Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)));
}

export function getSmartMetricDefaults(
  statuses: readonly GoalStatus[],
): Partial<Record<SessionChartMetricId, string>> {
  const score = normalizeMetricScore(statuses);
  if (score === null) return {};
  return Object.fromEntries(
    SESSION_CHART_METRICS.map((metric) => [
      metric.id,
      metric.options.find((option) => option.score === score)?.label || "",
    ]),
  ) as Partial<Record<SessionChartMetricId, string>>;
}

function sessionFormData(session: SessionLike): Record<string, unknown> {
  return asRecord(session.formData ?? session.form_data);
}

function sessionDate(session: SessionLike): string {
  return session.date || session.createdAt || session.created_at || session.session_date || "";
}

export function countDocumentedSessions(
  sessions: readonly SessionLike[],
  adaptiveSteps: readonly AdaptiveGoalSessionEvidence[] = [],
): number {
  const documented = new Set<string>();
  sessions.forEach((session, index) => {
    const hasNotes = Boolean(session.observations?.trim() || session.note?.trim());
    const formData = sessionFormData(session);
    const hasStructuredData = Object.entries(formData).some(([key, value]) =>
      !["profession", "formTitle", "fieldLabels"].includes(key) && hasMeaningfulValue(value),
    );
    if (!hasNotes && !hasStructuredData) return;
    const date = sessionDate(session);
    documented.add(session.id || `${date}:${index}`);
  });
  adaptiveSteps.forEach((step) => {
    const linkedSessionId = step.linkedPrivateSessionId || step.linkedOrganizationSessionId;
    if (linkedSessionId) documented.add(linkedSessionId);
  });
  return documented.size;
}

function hasMeaningfulValue(value: unknown): boolean {
  if (typeof value === "string") return Boolean(value.trim() && value.trim() !== "לא צוין");
  if (typeof value === "number" || typeof value === "boolean") return true;
  if (Array.isArray(value)) return value.some(hasMeaningfulValue);
  if (!value || typeof value !== "object") return false;
  return Object.entries(asRecord(value)).some(([key, item]) =>
    !["fieldLabels", "formTitle"].includes(key) && hasMeaningfulValue(item),
  );
}

function adaptiveSessionStatus(outcome: AdaptiveGoalSessionEvidence["outcome"]): SessionGoalStatus | null {
  if (outcome === "achieved") return "achieved";
  if (outcome === "in_progress") return "in_progress";
  if (outcome === "needs_more_practice") return "needs_practice";
  return null;
}

export function buildGoalProgressHistory(
  goals: readonly AgreedGoal[],
  sessions: readonly SessionLike[],
  mode: "private" | "organization",
  adaptiveSteps: readonly AdaptiveGoalSessionEvidence[] = [],
): Record<string, SessionGoalProgressEvent[]> {
  const allowedIds = new Set(goals.map((goal) => goal.id));
  const events: Record<string, SessionGoalProgressEvent[]> = {};

  for (const session of sessions) {
    const date = sessionDate(session);
    const sessionId = session.id || `${date}-${Object.keys(events).length}`;
    if (mode === "private") {
      const observations = session.observations || "";
      const selectedIds = parseWorkedGoalIds(observations);
      const statuses = parseGoalProgress(observations);
      const notAssessedIds = new Set(parseNotAssessedGoalIds(observations));
      for (const goalId of selectedIds) {
        if (!allowedIds.has(goalId) || notAssessedIds.has(goalId)) continue;
        (events[goalId] ||= []).push({
          sessionId,
          date,
          status: statuses[goalId] || "in_progress",
        });
      }
      continue;
    }

    const formData = sessionFormData(session);
    const workedGoals = formData.worked_goals;
    if (!Array.isArray(workedGoals)) continue;
    for (const value of workedGoals) {
      const goal = asRecord(value);
      const goalId = typeof goal.id === "string" ? goal.id : "";
      const status = goal.status;
      if (!allowedIds.has(goalId) || (status !== "not_started" && status !== "in_progress" && status !== "achieved")) {
        continue;
      }
      const rawOutcome = formData.outcome ?? goal.outcome;
      const adaptiveOutcome = rawOutcome === "achieved"
        || rawOutcome === "in_progress"
        || rawOutcome === "needs_more_practice"
        ? rawOutcome
        : null;
      const adaptiveStatus = (adaptiveOutcome ? adaptiveSessionStatus(adaptiveOutcome) : null) || status;
      const rawSupport = formData.actual_support_level ?? goal.actual_support_level;
      const actualSupportLevel = rawSupport === "full" || rawSupport === "partial" || rawSupport === "independent"
        ? rawSupport
        : undefined;
      (events[goalId] ||= []).push({
        sessionId,
        date,
        status: adaptiveStatus,
        ...(actualSupportLevel ? { actualSupportLevel } : {}),
        source: adaptiveOutcome ? "adaptive" : "regular",
      });
    }
  }

  for (const step of adaptiveSteps) {
    const goalId = step.goalId || "";
    const sessionId = step.linkedPrivateSessionId || step.linkedOrganizationSessionId || "";
    const status = adaptiveSessionStatus(step.outcome);
    if (!goalId || !sessionId || !status || !allowedIds.has(goalId)) continue;
    const date = step.sessionDate || step.completedAt || "";
    (events[goalId] ||= []).push({
      sessionId,
      date,
      status,
      source: "adaptive",
      ...(step.actualSupportLevel ? { actualSupportLevel: step.actualSupportLevel } : {}),
    });
  }

  for (const goalId of Object.keys(events)) {
    const uniqueBySession = new Map<string, SessionGoalProgressEvent>();
    for (const event of events[goalId]) uniqueBySession.set(event.sessionId, event);
    events[goalId] = [...uniqueBySession.values()].sort(
      (left, right) => new Date(left.date).getTime() - new Date(right.date).getTime(),
    );
  }
  return events;
}

export function latestGoalStatuses(
  goals: readonly AgreedGoal[],
  sessions: readonly SessionLike[],
  mode: "private" | "organization",
  adaptiveSteps: readonly AdaptiveGoalSessionEvidence[] = [],
): Record<string, SessionGoalStatus> {
  return Object.fromEntries(
    Object.entries(buildGoalProgressHistory(goals, sessions, mode, adaptiveSteps))
      .flatMap(([goalId, events]) => {
        const latest = events[events.length - 1];
        return latest ? [[goalId, latest.status]] : [];
      }),
  );
}

export function latestGoalPracticeDates(
  goals: readonly AgreedGoal[],
  sessions: readonly SessionLike[],
  mode: "private" | "organization",
  adaptiveSteps: readonly AdaptiveGoalSessionEvidence[] = [],
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(buildGoalProgressHistory(goals, sessions, mode, adaptiveSteps))
      .flatMap(([goalId, events]) => {
        const latest = events[events.length - 1];
        return latest?.date ? [[goalId, latest.date]] : [];
      }),
  );
}

export function getLastSessionGoalContext(
  goals: readonly AgreedGoal[],
  sessions: readonly SessionLike[],
  mode: "private" | "organization",
  adaptiveSteps: readonly AdaptiveGoalSessionEvidence[] = [],
): LastSessionGoalContext | null {
  const goalById = new Map(goals.map((goal) => [goal.id, goal]));
  const latest = Object.entries(buildGoalProgressHistory(goals, sessions, mode, adaptiveSteps))
    .flatMap(([goalId, events]) => events.map((event) => ({
      goal: goalById.get(goalId),
      ...event,
    })))
    .filter((event) => event.goal)
    .sort((left, right) => new Date(right.date).getTime() - new Date(left.date).getTime())[0];

  return latest?.goal
    ? { goalDescription: latest.goal.description, status: latest.status, date: latest.date }
    : null;
}

export function getPrivateLastSessionGoalContext(
  goals: readonly AgreedGoal[],
  sessions: readonly SessionLike[],
  adaptiveSteps: readonly AdaptiveGoalSessionEvidence[] = [],
): LastSessionGoalContext | null {
  return getLastSessionGoalContext(goals, sessions, "private", adaptiveSteps);
}

export const CLINICAL_QUICK_TAGS = [
  "השתתפות פעילה במשימה",
  "נדרש תיווך להשלמת המשימה",
  "יוזמה עצמאית במהלך המפגש",
  "נדרשה הפסקה להתארגנות",
  "תורגלה מיומנות חדשה",
] as const;

export function appendClinicalTag(current: string, tag: string): string {
  const normalized = current.trimEnd();
  if (normalized.split(/\n/).some((line) => line.trim() === tag)) return current;
  return normalized ? `${normalized}\n${tag}` : tag;
}

function conciseSessionDescription(value: string | undefined): string {
  const text = (value || "")
    .split("\n")
    .map((line) => line.replace(/^\*\*[^*\n]+:\*\*\s*/, "").trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "";
  const firstSentence = text.split(/(?<=[.!?])\s+/)[0] || text;
  return firstSentence.length > 180 ? `${firstSentence.slice(0, 177).trimEnd()}…` : firstSentence;
}

export function buildParentSessionMessage(input: {
  childName: string;
  goals: readonly { description: string; status: GoalStatus }[];
  metrics: Partial<Record<SessionChartMetricId, string>>;
  nextStep?: string;
  sessionDescription?: string;
}): string {
  const goalText = input.goals.length
    ? input.goals.map((goal) => goal.description).join(" וגם ")
    : "הפעילות שנבחרה למפגש";
  const statusText = input.goals.length
    ? input.goals.map((goal) => `${goal.description}: ${GOAL_STATUS_LABELS[goal.status]}`).join(" · ")
    : "";
  const metricText = SESSION_CHART_METRICS
    .map((metric) => input.metrics[metric.id] ? `${metric.label}: ${input.metrics[metric.id]}` : "")
    .filter(Boolean)
    .join(" · ");
  const practice = input.nextStep?.trim()
    || "אפשר להמשיך לתרגל את המטרה בפעילות יומיומית קצרה ונעימה.";
  const participation = conciseSessionDescription(input.sessionDescription);

  return [
    `שלום, רצינו לשתף ש${input.childName} השתתף/ה היום במפגש.`,
    participation ? `במפגש נצפה: ${participation}` : "",
    input.goals.length ? `עבדנו על ${goalText}.` : `במפגש תועדה ${goalText}.`,
    statusText ? `עדכון המטרות: ${statusText}.` : "",
    metricText ? `במפגש תועדו המדדים הבאים: ${metricText}.` : "נמשיך לעקוב אחר ההתקדמות במפגשים.",
    `להמשך, ${practice}`,
    "נמשיך לעדכן. תודה!",
  ].filter(Boolean).join("\n");
}

export function buildTeamSessionMessage(input: {
  childName: string;
  profession: string;
  note: string;
  goals: readonly { description: string; status: GoalStatus }[];
}): string {
  const goalLines = input.goals.map(
    (goal) => `• ${goal.description} — ${GOAL_STATUS_LABELS[goal.status]}`,
  );
  return [
    `עדכון לצוות הגן עבור ${input.childName} · ${input.profession}:`,
    input.note.trim(),
    goalLines.length ? `מטרות שנעבדו:\n${goalLines.join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export async function copySessionMessage(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  if (!copied) throw new Error("ההעתקה לא הצליחה");
}
