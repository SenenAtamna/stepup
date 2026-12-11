import { formatAppDate } from "@/lib/utils";
import { getUnknownSessionMetricValues } from "@/utils/metrics";

export type UnknownMetricReviewEntryData = {
  childId: string;
  childName: string;
  sessionId: string;
  sessionDate: string;
  metric: string;
  originalValue: string;
  isLocked: boolean;
};

type ReviewChild = {
  id: string;
  name: string;
};

type ReviewSession = {
  id?: string | null;
  child_id?: string | null;
  date?: string | null;
  observations?: string | null;
  is_locked?: boolean | null;
};

/** Build a private-caseload review list from session rows and currently loaded private children. */
export function buildUnknownMetricReviewEntries(
  sessions: readonly ReviewSession[],
  privateChildren: readonly ReviewChild[],
): UnknownMetricReviewEntryData[] {
  const childrenById = new Map(privateChildren.map((child) => [child.id, child]));

  return sessions.flatMap((session) => {
    if (!session.id || !session.child_id || !session.date) return [];
    const child = childrenById.get(session.child_id);
    if (!child || !Number.isFinite(new Date(session.date).getTime())) return [];

    return getUnknownSessionMetricValues(session.observations || "").map(({ metric, originalValue }) => ({
      childId: child.id,
      childName: child.name,
      sessionId: session.id!,
      sessionDate: formatAppDate(session.date!),
      metric,
      originalValue,
      isLocked: Boolean(session.is_locked),
    }));
  });
}
