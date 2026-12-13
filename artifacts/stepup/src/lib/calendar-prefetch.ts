import type { QueryClient } from "@tanstack/react-query";
import { addDays, startOfWeek } from "date-fns";
import {
  calendarEventsQueryOptions,
  calendarTreatmentOccurrencesQueryOptions,
} from "@/hooks/use-calendar-events";
import {
  calendarOrganizationChildrenQueryOptions,
  calendarPrivateChildrenQueryOptions,
} from "@/hooks/use-calendar-children";
import { calendarSessionsQueryOptions } from "@/hooks/use-sessions";
import { calendarWindowForDate } from "@/lib/calendar-window";
import { occurrenceDateKey } from "@/lib/calendar-occurrences";
import { clearUnusableCalendarPrefetches } from "@/lib/calendar-query-cache";

export async function prefetchCalendarData(
  queryClient: QueryClient,
  userId: string,
  organizationId: string | undefined,
  activeDate: Date = new Date(),
): Promise<void> {
  const calendarWindow = calendarWindowForDate(activeDate);
  const weekStart = startOfWeek(activeDate, { weekStartsOn: 0 });
  const weekEnd = addDays(weekStart, 6);
  const privateChildrenQuery = calendarPrivateChildrenQueryOptions(userId);
  const eventsQuery = calendarEventsQueryOptions(
      userId,
      calendarWindow.startDate,
      calendarWindow.endDate,
      organizationId || "",
    );
  const sessionsQuery = calendarSessionsQueryOptions(
      userId,
      calendarWindow.startDate,
      calendarWindow.endDate,
      organizationId || "",
    );
  const occurrencesQuery = calendarTreatmentOccurrencesQueryOptions(
      userId,
      occurrenceDateKey(weekStart),
      occurrenceDateKey(weekEnd),
      organizationId || "",
    );
  const queries = [
    queryClient.prefetchQuery(privateChildrenQuery),
    queryClient.prefetchQuery(eventsQuery),
    queryClient.prefetchQuery(sessionsQuery),
    queryClient.prefetchQuery(occurrencesQuery),
  ];
  if (organizationId) {
    const organizationChildrenQuery = calendarOrganizationChildrenQueryOptions(userId, organizationId);
    queries.push(queryClient.prefetchQuery(organizationChildrenQuery));
  }
  await Promise.all(queries);
  clearUnusableCalendarPrefetches(queryClient, userId);
}
