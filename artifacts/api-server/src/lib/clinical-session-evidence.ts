export type AdaptiveSessionEvidence = {
  id: string;
  sessionId: string;
  goalId: string | null;
  goalTitle: string;
  outcome: "achieved" | "in_progress" | "needs_more_practice";
  actualSupportLevel: "full" | "partial" | "independent" | null;
  date: string;
  therapistNote: string;
};

type SessionEvidenceRow = {
  id?: unknown;
  date?: unknown;
  session_date?: unknown;
  observations?: unknown;
  note?: unknown;
  form_data?: unknown;
};

type AdaptiveEvidenceRow = {
  id?: unknown;
  status?: unknown;
  linked_private_session_id?: unknown;
  linked_organization_session_id?: unknown;
  goal_id?: unknown;
  goal_title?: unknown;
  outcome?: unknown;
  actual_support_level?: unknown;
  completed_at?: unknown;
  therapist_note?: unknown;
};

export type ProgressAlert = {
  type: "progress" | "stagnation" | "achievement" | "suggestion";
  severity: "info" | "warning" | "critical";
  message: string;
  related_goal_id?: string;
};

const meaningfulFormData = (value: unknown): boolean => {
  if (typeof value === "string") return Boolean(value.trim() && value.trim() !== "לא צוין");
  if (typeof value === "number" || typeof value === "boolean") return true;
  if (Array.isArray(value)) return value.some(meaningfulFormData);
  if (!value || typeof value !== "object") return false;
  return Object.entries(value as Record<string, unknown>).some(([key, item]) =>
    !["profession", "formTitle", "fieldLabels"].includes(key) && meaningfulFormData(item),
  );
};

function hasSessionDocumentation(row: SessionEvidenceRow): boolean {
  return (typeof row.observations === "string" && Boolean(row.observations.trim()))
    || (typeof row.note === "string" && Boolean(row.note.trim()))
    || meaningfulFormData(row.form_data);
}

export function countUniqueDocumentedSessions(
  sessions: readonly SessionEvidenceRow[],
  adaptiveSteps: readonly AdaptiveEvidenceRow[] = [],
): number {
  const sessionIds = new Set<string>();
  sessions.forEach((session, index) => {
    if (!hasSessionDocumentation(session)) return;
    const id = typeof session.id === "string" && session.id
      ? session.id
      : `session-without-id-${index}`;
    sessionIds.add(id);
  });
  adaptiveSteps.forEach((step) => {
    if (step.status !== "completed") return;
    const linkedId = step.linked_private_session_id ?? step.linked_organization_session_id;
    if (typeof linkedId === "string" && linkedId) sessionIds.add(linkedId);
  });
  return sessionIds.size;
}

function validOutcome(value: unknown): value is AdaptiveSessionEvidence["outcome"] {
  return value === "achieved" || value === "in_progress" || value === "needs_more_practice";
}

function validSupport(value: unknown): value is NonNullable<AdaptiveSessionEvidence["actualSupportLevel"]> {
  return value === "full" || value === "partial" || value === "independent";
}

export function normalizeAdaptiveSessionEvidence(
  rows: readonly AdaptiveEvidenceRow[],
  sessionDates: ReadonlyMap<string, string>,
): AdaptiveSessionEvidence[] {
  return rows.flatMap((row) => {
    const sessionId = row.linked_private_session_id ?? row.linked_organization_session_id;
    if (
      row.status !== "completed"
      || typeof row.id !== "string"
      || typeof sessionId !== "string"
      || !validOutcome(row.outcome)
    ) return [];
    return [{
      id: row.id,
      sessionId,
      goalId: typeof row.goal_id === "string" && row.goal_id ? row.goal_id : null,
      goalTitle: typeof row.goal_title === "string" ? row.goal_title.slice(0, 500) : "",
      outcome: row.outcome,
      actualSupportLevel: validSupport(row.actual_support_level) ? row.actual_support_level : null,
      date: sessionDates.get(sessionId)
        || (typeof row.completed_at === "string" ? row.completed_at : ""),
      therapistNote: typeof row.therapist_note === "string" ? row.therapist_note.slice(0, 1200) : "",
    }];
  });
}

function isProgressAlert(value: unknown): value is ProgressAlert {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const alert = value as Record<string, unknown>;
  return (
    (alert.type === "progress"
      || alert.type === "stagnation"
      || alert.type === "achievement"
      || alert.type === "suggestion")
    && (alert.severity === "info" || alert.severity === "warning" || alert.severity === "critical")
    && typeof alert.message === "string"
    && Boolean(alert.message.trim())
  );
}

export function reconcileProgressAlerts(
  alerts: readonly unknown[],
  allowedGoalIds: ReadonlySet<string>,
): { alerts: ProgressAlert[]; mixedEvidence: boolean } {
  const normalized = alerts.filter(isProgressAlert).flatMap((alert) => {
    const candidate = alert as ProgressAlert & { goal_id?: string };
    const rawGoalId = candidate.related_goal_id || candidate.goal_id;
    const relatedGoalId = rawGoalId && allowedGoalIds.has(rawGoalId) ? rawGoalId : undefined;
    if ((candidate.type === "progress" || candidate.type === "stagnation") && !relatedGoalId) return [];
    return {
      type: candidate.type,
      severity: candidate.severity,
      message: candidate.message.trim().slice(0, 1200),
      ...(relatedGoalId ? { related_goal_id: relatedGoalId } : {}),
    };
  });
  const progressAlerts = normalized.filter((alert) => alert.type === "progress");
  const stagnationAlerts = normalized.filter((alert) => alert.type === "stagnation");
  if (!progressAlerts.length || !stagnationAlerts.length) {
    return { alerts: normalized, mixedEvidence: false };
  }

  const progressGoalIds = new Set(progressAlerts.map((alert) => alert.related_goal_id).filter(Boolean));
  const stagnationGoalIds = new Set(stagnationAlerts.map((alert) => alert.related_goal_id).filter(Boolean));
  const goalsAreDistinctAndGrounded = progressGoalIds.size === progressAlerts.length
    && stagnationGoalIds.size === stagnationAlerts.length
    && [...progressGoalIds].every((id) => !stagnationGoalIds.has(id));
  if (goalsAreDistinctAndGrounded) {
    return { alerts: normalized, mixedEvidence: true };
  }

  const firstConflict = Math.min(
    ...normalized.flatMap((alert, index) =>
      alert.type === "progress" || alert.type === "stagnation" ? [index] : [],
    ),
  );
  const withoutConflictingTrendAlerts = normalized.filter(
    (alert) => alert.type !== "progress" && alert.type !== "stagnation",
  );
  withoutConflictingTrendAlerts.splice(Math.min(firstConflict, withoutConflictingTrendAlerts.length), 0, {
    type: "suggestion",
    severity: "warning",
    message: "נראית תמונה מעורבת בין המטרות; כדאי לעבור על התיעוד של כל מטרה בנפרד.",
  });
  return { alerts: withoutConflictingTrendAlerts, mixedEvidence: true };
}
