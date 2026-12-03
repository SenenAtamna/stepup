// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTherapistSystemMessages } from "@/hooks/use-therapist-system-messages";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  readRows: [] as Array<{ message_id: string; user_id: string }>,
  readUserFilter: vi.fn(),
  readMessageFilter: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "therapist-test" } }),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: mocks.from,
  },
}));

const message = {
  id: "system-message-1",
  title: "הודעת בדיקה",
  content: "תוכן הודעה בטוח לבדיקה",
  target_type: "all",
  target_id: null,
  is_urgent: true,
  created_at: "2026-12-05T08:00:00.000Z",
};

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe("useTherapistSystemMessages", () => {
  beforeEach(() => {
    mocks.readRows = [];
    mocks.readUserFilter.mockClear();
    mocks.readMessageFilter.mockClear();
    mocks.upsert.mockImplementation(async (row: { message_id: string; user_id: string }) => {
      if (!mocks.readRows.some((read) =>
        read.message_id === row.message_id && read.user_id === row.user_id
      )) {
        mocks.readRows.push(row);
      }
      return { error: null };
    });
    mocks.from.mockImplementation((table: string) => {
      if (table === "system_messages") {
        const query = {
          select: vi.fn(() => query),
          order: vi.fn(() => query),
          limit: vi.fn(async () => ({ data: [message], error: null })),
        };
        return query;
      }
      if (table === "message_reads") {
        const query = {
          select: vi.fn(() => query),
          eq: vi.fn((_column: string, value: string) => {
            mocks.readUserFilter(value);
            return query;
          }),
          in: vi.fn(async (_column: string, ids: string[]) => {
            mocks.readMessageFilter(ids);
            return {
              data: mocks.readRows.filter((read) =>
                read.user_id === "therapist-test" && ids.includes(read.message_id)
              ),
              error: null,
            };
          }),
          upsert: mocks.upsert,
        };
        return query;
      }
      throw new Error(`Unexpected table: ${table}`);
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("loads only the authenticated user's read receipts and marks a message read immediately", async () => {
    const { result } = renderHook(() => useTherapistSystemMessages(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.messages).toHaveLength(1));
    expect(result.current.unreadCount).toBe(1);
    expect(mocks.readUserFilter).toHaveBeenCalledWith("therapist-test");
    expect(mocks.readMessageFilter).toHaveBeenCalledWith(["system-message-1"]);

    await act(async () => {
      await result.current.markAsRead("system-message-1");
    });

    await waitFor(() => expect(result.current.unreadCount).toBe(0));
    expect(mocks.upsert).toHaveBeenCalledWith(
      { message_id: "system-message-1", user_id: "therapist-test" },
      { onConflict: "message_id,user_id", ignoreDuplicates: true },
    );
  });
});
