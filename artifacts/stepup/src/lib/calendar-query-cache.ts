import type { QueryClient, QueryKey } from "@tanstack/react-query";

const CALENDAR_QUERY_ROOTS = new Set([
  "calendar_events",
  "calendar-treatment-occurrences",
  "calendar-organization-children",
  "calendar-children-private",
]);

function isCalendarQueryKey(queryKey: QueryKey): boolean {
  const [root, scope] = queryKey;
  return CALENDAR_QUERY_ROOTS.has(String(root))
    || (root === "sessions" && scope === "therapist");
}

export function invalidateCalendarQueries(
  queryClient: QueryClient,
  { includeChildren = false }: { includeChildren?: boolean } = {},
): void {
  for (const queryKey of [
    ["calendar_events"],
    ["calendar-treatment-occurrences"],
    ["calendar-organization-children"],
    ["sessions", "therapist"],
  ]) {
    void queryClient.invalidateQueries({ queryKey });
  }
  if (includeChildren) {
    void queryClient.invalidateQueries({ queryKey: ["calendar-children-private"] });
  }
}

export function clearCalendarQueryCache(queryClient: QueryClient): void {
  queryClient.removeQueries({ predicate: (query) => isCalendarQueryKey(query.queryKey) });
}

export function clearUnusableCalendarPrefetches(
  queryClient: QueryClient,
  userId: string,
): void {
  const unusableQueries = queryClient.getQueryCache().findAll({
    predicate: (query) => {
      const [root, scope, queryUserId] = query.queryKey;
      const isCalendarPrefetch =
        (root === "calendar_events" && scope === userId)
        || (root === "calendar-treatment-occurrences" && scope === userId)
        || (root === "calendar-organization-children" && scope === userId)
        || (root === "calendar-children-private" && scope === userId)
        || (root === "sessions" && scope === "therapist" && queryUserId === userId);
      const hasNoUsableData = query.state.data === undefined;
      const failed = query.state.status === "error";
      const cancelled = query.state.status === "pending" && query.state.fetchStatus === "idle";
      return isCalendarPrefetch && hasNoUsableData && (failed || cancelled);
    },
  });

  for (const query of unusableQueries) {
    queryClient.removeQueries({ queryKey: query.queryKey, exact: true });
  }
}
