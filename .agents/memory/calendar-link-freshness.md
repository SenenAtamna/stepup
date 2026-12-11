---
name: Calendar meeting-link freshness
description: Keep cached private and organization meeting links current when therapists browse calendar periods.
---

When a calendar observer switches between week-keyed queries, `refetchOnMount: "always"` alone may not refresh an inactive cached query because the observer itself remains mounted. Mark calendar sessions stale immediately (`staleTime: 0`) so switching back fetches current links. Organization meeting IDs come from a separate organization-wide query, so explicitly refetch that source when the calendar period changes.

**Why:** The calendar stays mounted while the selected week changes, and link associations can change elsewhere; cached session query data may otherwise remain fresh for its stale-time window.

**How to apply:** If meeting-link indicators are stale after navigating between weeks, verify both the private session query and organization linked-event query refresh on the same period transition.
