// @vitest-environment jsdom
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/models";

const { state } = vi.hoisted(() => ({
  state: {
    sessions: [] as Session[],
    organizationSessions: [] as { id: string; calendar_event_id: string | null }[],
  },
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "therapist-1" }, loading: false }),
}));

vi.mock("@/hooks/use-therapist", () => ({
  useTherapist: () => ({
    therapist: { organizationId: "org-1" },
    loading: false,
  }),
}));

vi.mock("@/hooks/use-children", () => ({
  useChildren: () => ({
    data: [],
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/lib/apiClient", () => ({
  invokeApi: vi.fn(async () => ({
    data: {
      organization: { id: "org-1", name: "גן שקד" },
      children: [{ id: "org-child-1", name: "ילד מהארגון", age: 5 }],
      linkedCalendarEventIds: state.organizationSessions
        .map((session) => session.calendar_event_id)
        .filter((eventId): eventId is string => Boolean(eventId)),
    },
    error: null,
  })),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const query: Record<string, any> = {};
      for (const method of ["select", "eq", "gte", "lt", "or"]) {
        query[method] = vi.fn(() => query);
      }
      query.order = vi.fn(async () => ({
        data: state.sessions.map((session) => ({
          ...session,
          children: { name: "ילד מהארגון" },
        })),
        error: null,
      }));
      return query;
    }),
  },
}));

import { useCalendarChildren } from "@/hooks/use-calendar-children";
import { useTherapistSessions } from "@/hooks/use-sessions";
import { isUnlinkedSession } from "@/lib/calendar-occurrences";

const MEETING_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_MEETING_ID = "22222222-2222-4222-8222-222222222222";
const UNLINKED_MEETING_ID = "33333333-3333-4333-8333-333333333333";
const SESSION_DATE = "2026-11-23T09:00:00.000Z";

function makeSession(
  id: string,
  calendarEventId: string | null,
  childId = "org-child-1",
): Session {
  return {
    id,
    child_id: childId,
    date: SESSION_DATE,
    observations: "תיעוד",
    is_locked: false,
    created_at: SESSION_DATE,
    calendar_event_id: calendarEventId,
  };
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

beforeEach(() => {
  state.sessions = [];
  state.organizationSessions = [];
});

afterEach(() => {
  cleanup();
});

describe("calendar meeting-link freshness", () => {
  it("refreshes private and organization meeting links both ways without reattaching history", async () => {
    const useCalendarData = () => ({
      sessions: useTherapistSessions("2026-11-23", "2026-11-29", [
        MEETING_ID,
        OTHER_MEETING_ID,
        UNLINKED_MEETING_ID,
      ]),
      organization: useCalendarChildren(),
    });

    // Separate query clients model independent browser tabs.
    const firstCalendar = renderHook(useCalendarData, { wrapper: createWrapper() });
    const secondCalendar = renderHook(useCalendarData, { wrapper: createWrapper() });

    await waitFor(() => {
      expect(firstCalendar.result.current.sessions.data).toEqual([]);
      expect(secondCalendar.result.current.sessions.data).toEqual([]);
      expect(firstCalendar.result.current.organization.linkedCalendarEventIds).toEqual([]);
      expect(secondCalendar.result.current.organization.linkedCalendarEventIds).toEqual([]);
    });

    // Another tab saves an organization session and the organization endpoint
    // reports the meeting link, while a private meeting gets its own session.
    // Returning to the open calendars triggers focus.
    state.sessions = [
      makeSession("session-private", OTHER_MEETING_ID, "private-child-1"),
      makeSession("session-unlinked", null),
    ];
    state.organizationSessions = [{ id: "organization-session", calendar_event_id: MEETING_ID }];
    act(() => {
      window.dispatchEvent(new Event("visibilitychange"));
    });

    await waitFor(() => {
      for (const calendar of [firstCalendar, secondCalendar]) {
        expect(
          calendar.result.current.sessions.data?.find(
            (session) => session.calendar_event_id === OTHER_MEETING_ID,
          )?.id,
        ).toBe("session-private");
        expect(calendar.result.current.organization.linkedCalendarEventIds).toContain(MEETING_ID);

        const sameDayHistory = calendar.result.current.sessions.data?.find(
          (session) => session.id === "session-unlinked",
        );
        expect(sameDayHistory).toBeDefined();
        expect(isUnlinkedSession(sameDayHistory!, [])).toBe(true);
        expect(
          calendar.result.current.sessions.data?.find(
            (session) => session.calendar_event_id === UNLINKED_MEETING_ID,
          ),
        ).toBeUndefined();
      }
    });

    // Another tab removes both meeting links without deleting either saved
    // session. The open calendars should clear the associations after focus.
    state.sessions = state.sessions.map((session) =>
      session.id === "session-private"
        ? { ...session, calendar_event_id: null }
        : session,
    );
    state.organizationSessions = state.organizationSessions.map((session) => ({
      ...session,
      calendar_event_id: null,
    }));
    act(() => {
      window.dispatchEvent(new Event("visibilitychange"));
    });

    await waitFor(() => {
      for (const calendar of [firstCalendar, secondCalendar]) {
        const savedPrivateSession = calendar.result.current.sessions.data?.find(
          (session) => session.id === "session-private",
        );
        expect(savedPrivateSession).toBeDefined();
        expect(savedPrivateSession?.calendar_event_id).toBeNull();
        expect(savedPrivateSession?.calendar_occurrence_id).toBeFalsy();
        expect(state.organizationSessions).toEqual([
          { id: "organization-session", calendar_event_id: null },
        ]);
        expect(calendar.result.current.organization.linkedCalendarEventIds).not.toContain(MEETING_ID);

        // Neither the unlinked session nor same-day history is reassigned to
        // another meeting simply because the date and child still match.
        for (const eventId of [MEETING_ID, OTHER_MEETING_ID, UNLINKED_MEETING_ID]) {
          expect(
            calendar.result.current.sessions.data?.find(
              (session) => session.calendar_event_id === eventId,
            ),
          ).toBeUndefined();
        }
        expect(
          calendar.result.current.sessions.data?.find(
            (session) => session.id === "session-unlinked",
          ),
        ).toBeDefined();
      }
    });
  });
});
