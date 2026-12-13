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

export async function prefetchCalendarData(
  queryClient: QueryClient,
  userId: string,
  organizationId: string | undefined,
  activeDate: Date = new Date(),
): Promise<void> {
  const calendarWindow = calendarWindowForDate(activeDate);
  const weekStart = startOfWeek(activeDate, { weekStartsOn: 0 });
  const weekEnd = addDays(weekStart, 6);
  const queries = [
    queryClient.prefetchQuery(calendarPrivateChildrenQueryOptions(userId)),
    queryClient.prefetchQuery(calendarEventsQueryOptions(
      userId,
      calendarWindow.startDate,
      calendarWindow.endDate,
      organizationId || "",
    )),
    queryClient.prefetchQuery(calendarSessionsQueryOptions(
      userId,
      calendarWindow.startDate,
      calendarWindow.endDate,
      organizationId || "",
    )),
    queryClient.prefetchQuery(calendarTreatmentOccurrencesQueryOptions(
      userId,
      occurrenceDateKey(weekStart),
      occurrenceDateKey(weekEnd),
      organizationId || "",
    )),
  ];
  if (organizationId) {
    queries.push(queryClient.prefetchQuery(
      calendarOrganizationChildrenQueryOptions(userId, organizationId),
    ));
  }
  await Promise.all(queries);
}
