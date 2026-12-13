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
    filters: [] as Array<{ table: string; method: string; column: string; value: unknown }>,
    failingTables: [] as string[],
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
      const builder: Record<string, unknown> = {};
      const result = () => state.failingTables.includes(table)
        ? { data: null, error: { message: `failed ${table}` } }
        : { data: [], error: null };
      Object.assign(builder, {
        select: (fields: string) => {
          state.selects.push(fields);
          return builder;
        },
        eq: (column: string, value: unknown) => {
          state.filters.push({ table, method: "eq", column, value });
          return builder;
        },
        is: (column: string, value: unknown) => {
          state.filters.push({ table, method: "is", column, value });
          return builder;
        },
        gte: (column: string, value: unknown) => {
          state.filters.push({ table, method: "gte", column, value });
          return builder;
        },
        lte: (column: string, value: unknown) => {
          state.filters.push({ table, method: "lte", column, value });
          return builder;
        },
        lt: (column: string, value: unknown) => {
          state.filters.push({ table, method: "lt", column, value });
          return builder;
        },
        order: async () => result(),
        then: (
          resolve: (value: ReturnType<typeof result>) => unknown,
          reject?: (reason: unknown) => unknown,
        ) => Promise.resolve(result()).then(resolve, reject),
      });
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
  clearUnusableCalendarPrefetches,
  invalidateCalendarQueries,
} from "@/lib/calendar-query-cache";

afterEach(() => {
  cleanup();
  state.selects = [];
  state.tables = [];
  state.filters = [];
  state.failingTables = [];
});

describe("calendar loading performance", () => {
  it("uses slim, independent, user-and-window-scoped queries for prefetch", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    const activeDate = new Date(2026, 11, 13, 12);
    const window = calendarWindowForDate(activeDate);

    await prefetchCalendarData(queryClient, "therapist-a", undefined, activeDate);
    expect(
      (new Date(`${window.endDate}T00:00:00Z`).getTime()
        - new Date(`${window.startDate}T00:00:00Z`).getTime())
        / (24 * 60 * 60 * 1000),
    ).toBe(89);
    expect(queryClient.getQueryData(calendarSessionsQueryOptions(
      "therapist-a",
      window.startDate,
      window.endDate,
      "",
    ).queryKey)).toEqual([]);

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
    const sessionsFilters = state.filters.filter((filter) => filter.table === "sessions");
    const sessionWindowStart = new Date(`${window.startDate}T00:00:00`).toISOString();
    const sessionWindowEnd = new Date(`${window.endDate}T00:00:00`);
    sessionWindowEnd.setDate(sessionWindowEnd.getDate() + 1);
    expect(sessionsFilters).toEqual(expect.arrayContaining([
      { table: "sessions", method: "gte", column: "date", value: sessionWindowStart },
      {
        table: "sessions",
        method: "lt",
        column: "date",
        value: sessionWindowEnd.toISOString(),
      },
    ]));
    expect(sessionsFilters.some((filter) => filter.column === "therapist_id")).toBe(false);
    const eventFilters = state.filters.filter((filter) => filter.table === "calendar_events");
    const eventWindowStart = new Date(`${window.startDate}T00:00:00`).toISOString();
    const eventWindowEnd = new Date(`${window.endDate}T00:00:00`);
    eventWindowEnd.setDate(eventWindowEnd.getDate() + 1);
    expect(eventFilters).toEqual(expect.arrayContaining([
      { table: "calendar_events", method: "gte", column: "date", value: eventWindowStart },
      {
        table: "calendar_events",
        method: "lt",
        column: "date",
        value: eventWindowEnd.toISOString(),
      },
    ]));
    expect(state.filters).toEqual(expect.arrayContaining([
      expect.objectContaining({ table: "calendar_events", method: "eq", column: "therapist_id" }),
      expect.objectContaining({ table: "calendar_events", method: "gte", column: "date" }),
      expect.objectContaining({ table: "calendar_events", method: "lt", column: "date" }),
      expect.objectContaining({ table: "calendar_treatment_occurrences", method: "eq", column: "therapist_id" }),
      expect.objectContaining({ table: "calendar_treatment_occurrences", method: "gte", column: "occurrence_date" }),
      expect.objectContaining({ table: "calendar_treatment_occurrences", method: "lte", column: "occurrence_date" }),
      expect.objectContaining({ table: "children", method: "is", column: "organization_id" }),
    ]));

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

  it("removes failed or cancelled calendar prefetches so navigation can retry cleanly", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    const activeDate = new Date(2026, 11, 13, 12);
    const window = calendarWindowForDate(activeDate);
    const sessionOptions = calendarSessionsQueryOptions(
      "therapist-a",
      window.startDate,
      window.endDate,
      "",
    );
    state.failingTables = ["sessions"];

    await prefetchCalendarData(queryClient, "therapist-a", undefined, activeDate);
    expect(queryClient.getQueryCache().find({
      queryKey: sessionOptions.queryKey,
      exact: true,
    })).toBeUndefined();

    await expect(queryClient.fetchQuery(sessionOptions)).rejects.toThrow("failed sessions");
    expect(queryClient.getQueryCache().find({
      queryKey: sessionOptions.queryKey,
      exact: true,
    })?.state.status).toBe("error");

    clearUnusableCalendarPrefetches(queryClient, "therapist-a");
    expect(queryClient.getQueryCache().find({
      queryKey: sessionOptions.queryKey,
      exact: true,
    })).toBeUndefined();
    const abortedQueryKey = ["sessions", "therapist", "therapist-a", "", "aborted-window"] as const;
    const abortedPrefetch = queryClient.prefetchQuery({
      queryKey: abortedQueryKey,
      queryFn: ({ signal }) => new Promise<never>((_resolve, reject) => {
        if (signal.aborted) {
          reject(new Error("aborted"));
          return;
        }
        signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      }),
    });
    await queryClient.cancelQueries({ queryKey: abortedQueryKey, exact: true });
    await abortedPrefetch;
    expect(queryClient.getQueryCache().find({
      queryKey: abortedQueryKey,
      exact: true,
    })?.state.fetchStatus).toBe("idle");

    clearUnusableCalendarPrefetches(queryClient, "therapist-a");
    expect(queryClient.getQueryCache().find({
      queryKey: abortedQueryKey,
      exact: true,
    })).toBeUndefined();

    state.failingTables = [];
    await prefetchCalendarData(queryClient, "therapist-a", undefined, activeDate);
    expect(queryClient.getQueryData(sessionOptions.queryKey)).toEqual([]);

    const cancelledKey = ["calendar_events", "therapist-a", "", "cancelled-window"];
    const cancelledFetch = queryClient.fetchQuery({
      queryKey: cancelledKey,
      queryFn: ({ signal }) => new Promise<never>((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("cancelled")), { once: true });
      }),
    });
    await Promise.resolve();
    await queryClient.cancelQueries({ queryKey: cancelledKey, exact: true });
    await expect(cancelledFetch).rejects.toThrow();
    expect(queryClient.getQueryCache().find({
      queryKey: cancelledKey,
      exact: true,
    })?.state).toMatchObject({ status: "pending", fetchStatus: "idle", data: undefined });

    clearUnusableCalendarPrefetches(queryClient, "therapist-a");
    expect(queryClient.getQueryCache().find({
      queryKey: cancelledKey,
      exact: true,
    })).toBeUndefined();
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
