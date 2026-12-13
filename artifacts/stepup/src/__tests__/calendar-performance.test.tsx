// @vitest-environment jsdom
import React from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CalendarTimeGridSkeleton } from "@/components/CalendarTimeGridSkeleton";

const { state } = vi.hoisted(() => ({
  state: {
    selects: [] as string[],
    tables: [] as string[],
  },
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "therapist-a" }, loading: false }),
}));

vi.mock("@/lib/apiClient", () => ({
  invokeApi: vi.fn(async () => ({
    data: { children: [], linkedCalendarEventIds: [] },
    error: null,
  })),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => {
      state.tables.push(table);
      let builder: Record<string, unknown>;
      const result = { data: [], error: null };
      builder = {
        select: (fields: string) => {
          state.selects.push(fields);
          return builder;
        },
        eq: () => builder,
        is: () => builder,
        gte: () => builder,
        lte: () => builder,
        lt: () => builder,
        order: async () => result,
        then: (
          resolve: (value: typeof result) => unknown,
          reject?: (reason: unknown) => unknown,
        ) => Promise.resolve(result).then(resolve, reject),
      };
      return builder;
    },
  },
}));

import {
  calendarEventsQueryOptions,
  calendarTreatmentOccurrencesQueryOptions,
} from "@/hooks/use-calendar-events";
import { calendarSessionsQueryOptions } from "@/hooks/use-sessions";
import { prefetchCalendarData } from "@/lib/calendar-prefetch";
import { calendarWindowForDate } from "@/lib/calendar-window";
import {
  clearCalendarQueryCache,
  invalidateCalendarQueries,
} from "@/lib/calendar-query-cache";

afterEach(() => {
  cleanup();
  state.selects = [];
  state.tables = [];
});

describe("calendar loading performance", () => {
  it("uses slim, independent, user-and-window-scoped queries for prefetch", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    const activeDate = new Date(2026, 11, 13, 12);
    const window = calendarWindowForDate(activeDate);

    await prefetchCalendarData(queryClient, "therapist-a", undefined, activeDate);

    expect(state.tables).toEqual(expect.arrayContaining([
      "children",
      "calendar_events",
      "sessions",
      "calendar_treatment_occurrences",
    ]));
    expect(state.selects).toContain("id,name,age,gender,therapist_id,organization_id,created_at,schedule");
    expect(state.selects).toContain(
      "id,therapist_id,title,type,date,description,sessions!sessions_calendar_event_id_fkey(id,child_id,date,is_locked,created_at,calendar_occurrence_id,calendar_event_id,worksheet_name,children!inner(name))",
    );
    expect(state.selects).toContain(
      "id,child_id,date,is_locked,created_at,calendar_occurrence_id,calendar_event_id,worksheet_name,children!inner(name)",
    );
    expect(state.selects).toContain(
      "id,therapist_id,child_id,schedule_slot_id,occurrence_date,start_time,end_time,attendance_status",
    );
    expect(state.selects).not.toContain("*");

    const eventsQuery = calendarEventsQueryOptions(
      "therapist-a",
      window.startDate,
      window.endDate,
      "org-a",
    );
    const otherUserQuery = calendarEventsQueryOptions(
      "therapist-b",
      window.startDate,
      window.endDate,
      "org-a",
    );
    const otherOrganizationQuery = calendarEventsQueryOptions(
      "therapist-a",
      window.startDate,
      window.endDate,
      "org-b",
    );
    expect(eventsQuery.queryKey).not.toEqual(otherUserQuery.queryKey);
    expect(eventsQuery.queryKey).not.toEqual(otherOrganizationQuery.queryKey);
    expect(calendarSessionsQueryOptions(
      "therapist-a",
      window.startDate,
      window.endDate,
      "org-a",
    ).queryKey).toContain(window.key);
    expect(calendarTreatmentOccurrencesQueryOptions(
      "therapist-a",
      window.startDate,
      window.endDate,
      "org-a",
    ).queryKey).toContain(window.key);
  });

  it("shows cached calendar data immediately without a cold-load skeleton", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    const options = calendarEventsQueryOptions(
      "therapist-a",
      "2026-12-01",
      "2027-02-28",
      "org-a",
    );
    queryClient.setQueryData(options.queryKey, [{
      id: "event-1",
      therapist_id: "therapist-a",
      title: "פגישה שמורה",
      type: "general",
      date: "2026-12-13T09:00:00.000Z",
    }]);

    function CachedCalendar() {
      const query = useQuery(options);
      if (query.isLoading) {
        return <CalendarTimeGridSkeleton dates={[new Date(2026, 11, 13)]} />;
      }
      return <p>{query.data?.[0]?.title}</p>;
    }

    render(
      <QueryClientProvider client={queryClient}>
        <CachedCalendar />
      </QueryClientProvider>,
    );

    expect(screen.getByText("פגישה שמורה")).toBeTruthy();
    expect(screen.queryByTestId("calendar-time-grid-skeleton")).toBeNull();
  });

  it("invalidates changed calendar and child data, then clears it on sign-out", () => {
    const queryClient = new QueryClient();
    const eventOptions = calendarEventsQueryOptions(
      "therapist-a",
      "2026-12-01",
      "2027-02-28",
      "org-a",
    );
    const sessionOptions = calendarSessionsQueryOptions(
      "therapist-a",
      "2026-12-01",
      "2027-02-28",
      "org-a",
    );
    const childKey = ["calendar-children-private", "therapist-a"];
    queryClient.setQueryData(eventOptions.queryKey, []);
    queryClient.setQueryData(sessionOptions.queryKey, []);
    queryClient.setQueryData(childKey, []);

    invalidateCalendarQueries(queryClient, { includeChildren: true });
    expect(queryClient.getQueryCache().find({ queryKey: eventOptions.queryKey })?.state.isInvalidated).toBe(true);
    expect(queryClient.getQueryCache().find({ queryKey: sessionOptions.queryKey })?.state.isInvalidated).toBe(true);
    expect(queryClient.getQueryCache().find({ queryKey: childKey })?.state.isInvalidated).toBe(true);

    queryClient.setQueryData(["calendar_events", "therapist-b", "org-b", "other-window"], []);
    clearCalendarQueryCache(queryClient);
    expect(queryClient.getQueryData(eventOptions.queryKey)).toBeUndefined();
    expect(queryClient.getQueryData(sessionOptions.queryKey)).toBeUndefined();
    expect(queryClient.getQueryData(childKey)).toBeUndefined();
    expect(queryClient.getQueryData(["calendar_events", "therapist-b", "org-b", "other-window"])).toBeUndefined();
  });

  it("shows a stable RTL hour grid on a cold load", () => {
    render(<CalendarTimeGridSkeleton dates={[new Date(2026, 11, 13)]} />);

    expect(screen.getByTestId("calendar-time-grid-skeleton").getAttribute("dir")).toBe("rtl");
    expect(screen.getAllByTestId("calendar-skeleton-hour-row")).toHaveLength(10);
    expect(screen.getByText("08:00")).toBeTruthy();
    expect(screen.getByText("17:00")).toBeTruthy();
  });
});
