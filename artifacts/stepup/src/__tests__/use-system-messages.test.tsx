// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSystemMessages } from "@/hooks/use-system-messages";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  channel: {
    on: vi.fn(),
    subscribe: vi.fn(),
  },
  channelFactory: vi.fn(),
  removeChannel: vi.fn(),
  realtimeHandlers: [] as Array<{
    filter: { event: string; schema: string; table: string };
    callback: () => void;
  }>,
  messageLimit: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: mocks.from,
    channel: mocks.channelFactory,
    removeChannel: mocks.removeChannel,
  },
}));

const message = {
  id: "message-1",
  admin_id: "admin-test",
  title: "עדכון מערכת",
  content: "תוכן בדיקה",
  target_type: "all",
  target_id: null,
  is_urgent: true,
  created_at: "2026-12-05T08:00:00.000Z",
};

describe("useSystemMessages", () => {
  beforeEach(() => {
    mocks.realtimeHandlers.length = 0;
    mocks.messageLimit.mockResolvedValue({ data: [message], error: null });
    mocks.channel.on.mockImplementation((_event, filter, callback) => {
      mocks.realtimeHandlers.push({ filter, callback });
      return mocks.channel;
    });
    mocks.channel.subscribe.mockReturnValue(mocks.channel);
    mocks.channelFactory.mockReturnValue(mocks.channel);
    mocks.removeChannel.mockResolvedValue(undefined);
    mocks.from.mockImplementation((table: string) => {
      if (table === "system_messages") {
        const query = {
          select: vi.fn(() => query),
          order: vi.fn(() => query),
          limit: mocks.messageLimit,
        };
        return query;
      }
      if (table === "profiles") {
        const query = {
          select: vi.fn(() => query),
          in: vi.fn(async () => ({
            data: [{ id: "admin-test", full_name: "מנהל בדיקה" }],
            error: null,
          })),
        };
        return query;
      }
      if (table === "message_reads") {
        const query = {
          select: vi.fn(() => query),
          in: vi.fn(async () => ({
            data: [{ message_id: "message-1" }],
            error: null,
          })),
        };
        return query;
      }
      throw new Error(`Unexpected table: ${table}`);
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("refreshes administrator read totals when read receipts arrive", async () => {
    const { result } = renderHook(() => useSystemMessages());

    await waitFor(() => expect(result.current.messages[0]?.read_count).toBe(1));
    expect(mocks.realtimeHandlers.map(({ filter }) => filter.table)).toContain(
      "message_reads",
    );

    await act(async () => {
      mocks.realtimeHandlers
        .find(({ filter }) => filter.table === "message_reads")
        ?.callback();
    });

    await waitFor(() => expect(mocks.messageLimit).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.messages[0]?.read_count).toBe(1));
  });
});
