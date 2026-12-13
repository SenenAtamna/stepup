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
