export const ANNUAL_WORK_PLAN_PERIOD_LABELS = [
  "תחילת שנה",
  "אמצע שנה",
  "סוף שנה",
] as const;

export const ANNUAL_WORK_PLAN_BLOCK_LABELS = [
  "פתיחה וביסוס",
  "תרגול והפחתת תיווך",
  "הכללה והערכה",
] as const;

export function formatHebrewSessionCount(count: number): string {
  return count === 1 ? "מפגש אחד" : `${count} מפגשים`;
}

export type SessionGoalCount = {
  goalIndex: number;
  sessionCount?: number;
};

export type SessionBlockLayout = {
  label: string;
  sessionStart?: number;
  sessionEnd?: number;
  sessionEstimate?: number;
  goalAllocations: SessionGoalCount[];
  allocationMode: string;
};

export type SessionPeriodLayout = {
  label: string;
  sessionStart?: number;
  sessionEnd?: number;
  sessionEstimate?: number;
  goalAllocations: SessionGoalCount[];
  blocks: SessionBlockLayout[];
};

export function distributeEstimatedSessions(estimatedSessions: number): [number, number, number] {
  const base = Math.floor(estimatedSessions / 3);
  const remainder = estimatedSessions % 3;
  return [
    base + (remainder > 0 ? 1 : 0),
    base + (remainder > 1 ? 1 : 0),
    base,
  ];
}

function divideIntoBlocks(count: number): number[] {
  if (count <= 0) return [0, 0, 0];
  const blockCount = Math.min(3, count);
  const base = Math.floor(count / blockCount);
  const remainder = count % blockCount;
  return Array.from({ length: blockCount }, (_, index) => base + (index < remainder ? 1 : 0));
}

export function createAnnualSessionLayout(
  estimatedSessions: number | undefined,
  goalCount: number,
): SessionPeriodLayout[] {
  const safeGoalCount = Math.max(1, Math.floor(goalCount));
  const periodCounts = estimatedSessions === undefined
    ? undefined
    : distributeEstimatedSessions(estimatedSessions);
  let nextSession = 1;

  return ANNUAL_WORK_PLAN_PERIOD_LABELS.map((label, periodIndex) => {
    const periodCount = periodCounts?.[periodIndex];
    const hasNumbers = periodCount !== undefined;
    const periodStart = hasNumbers && periodCount > 0 ? nextSession : undefined;
    const periodEnd = periodStart === undefined ? undefined : periodStart + periodCount! - 1;
    const blockCounts = hasNumbers
      ? divideIntoBlocks(periodCount!)
      : [undefined, undefined, undefined];
    let blockStart = periodStart;

    const blocks: SessionBlockLayout[] = blockCounts.map((blockCount, blockIndex) => {
      const blockLabel = blockCounts.length === 1
        ? "מפגש משולב — פתיחה, תרגול והערכה"
        : blockCounts.length === 2
          ? (blockIndex === 0 ? "פתיחה וביסוס" : "תרגול והערכה")
          : ANNUAL_WORK_PLAN_BLOCK_LABELS[blockIndex];
      const blockEnd = blockStart !== undefined && blockCount !== undefined && blockCount > 0
        ? blockStart + blockCount - 1
        : undefined;
      const counts = Array.from({ length: safeGoalCount }, () => 0);
      if (blockStart !== undefined && blockEnd !== undefined) {
        for (let sessionNumber = blockStart; sessionNumber <= blockEnd; sessionNumber += 1) {
          counts[(sessionNumber - 1) % safeGoalCount] += 1;
        }
      }
      const activeGoals = hasNumbers ? counts.filter((count) => count > 0).length : safeGoalCount;
      const allocations = Array.from({ length: safeGoalCount }, (_, goalIndex) => ({
        goalIndex,
        ...(hasNumbers ? { sessionCount: counts[goalIndex] } : {}),
      }));
      const block: SessionBlockLayout = {
        label: blockLabel,
        ...(blockStart !== undefined && blockEnd !== undefined
          ? {
              sessionStart: blockStart,
              sessionEnd: blockEnd,
              sessionEstimate: blockCount,
            }
          : {}),
        goalAllocations: allocations,
        allocationMode: activeGoals > 1 ? "מיקוד משולב" : "מיקוד במטרה",
      };
      if (blockEnd !== undefined) blockStart = blockEnd + 1;
      return block;
    });

    const periodGoalCounts = Array.from({ length: safeGoalCount }, (_, goalIndex) => ({
      goalIndex,
      ...(hasNumbers
        ? {
            sessionCount: blocks.reduce(
              (sum, block) => sum + (block.goalAllocations[goalIndex]?.sessionCount ?? 0),
              0,
            ),
          }
        : {}),
    }));
    if (periodEnd !== undefined) nextSession = periodEnd + 1;
    return {
      label,
      ...(hasNumbers
        ? {
            sessionEstimate: periodCount,
            ...(periodStart !== undefined && periodEnd !== undefined
              ? { sessionStart: periodStart, sessionEnd: periodEnd }
              : {}),
          }
        : {}),
      goalAllocations: periodGoalCounts,
      blocks,
    };
  });
}
