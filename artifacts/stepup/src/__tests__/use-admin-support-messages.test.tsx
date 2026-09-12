// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ADMIN_SUPPORT_MESSAGES_POLL_INTERVAL_MS,
  useAdminSupportMessages,
} from "@/hooks/use-admin-support-messages";
import type { AdminSupportMessage } from "@/lib/models";

const { invokeApi } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));

const message = (overrides: Partial<AdminSupportMessage> = {}) => ({
  id: "message-1",
  subject: "עזרה",
  content: "תוכן",
  status: "open" as const,
  created_at: "2026-09-12T10:00:00.000Z",
  ...overrides,
});

describe("useAdminSupportMessages", () => {
  let list: AdminSupportMessage[];

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers();
    list = [message()];
    invokeApi.mockImplementation(async (_route: string, body: { action: string }) => {
      if (body.action === "list") {
        return { data: { messages: list }, error: null };
      }
      return { data: { message: list[0] }, error: null };
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const flushReact = async () => {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  it("polls for new messages while the page is visible", async () => {
    const { result } = renderHook(() => useAdminSupportMessages());
    await flushReact();
    expect(result.current.loading).toBe(false);

    list = [message(), message({ id: "message-2", subject: "פנייה חדשה" })];
    await act(async () => {
      vi.advanceTimersByTime(ADMIN_SUPPORT_MESSAGES_POLL_INTERVAL_MS);
      await Promise.resolve();
    });

    expect(result.current.messages).toHaveLength(2);
    expect(invokeApi).toHaveBeenCalledWith("admin/support-messages", {
      action: "list",
    });
  });

  it("refreshes immediately after reconnecting", async () => {
    const { result } = renderHook(() => useAdminSupportMessages());
    await flushReact();
    expect(result.current.loading).toBe(false);
    const callsBeforeReconnect = invokeApi.mock.calls.length;

    list = [message({ subject: "התקבל לאחר חיבור מחדש" })];
    await act(async () => {
      window.dispatchEvent(new Event("online"));
      await Promise.resolve();
    });

    expect(result.current.messages[0]?.subject).toBe("התקבל לאחר חיבור מחדש");
    expect(invokeApi.mock.calls.length).toBeGreaterThan(callsBeforeReconnect);
  });

  it("keeps a local status change when a concurrent refresh is stale", async () => {
    let resolveList!: (value: {
      data: { messages: AdminSupportMessage[] };
      error: null;
    }) => void;
    const pendingList = new Promise<{
      data: { messages: AdminSupportMessage[] };
      error: null;
    }>((resolve) => {
      resolveList = resolve;
    });
    invokeApi
      .mockResolvedValueOnce({ data: { messages: list }, error: null })
      .mockReturnValueOnce(pendingList)
      .mockResolvedValue({ data: { message: message({ status: "in_progress" }) }, error: null });

    const { result } = renderHook(() => useAdminSupportMessages());
    await flushReact();
    expect(result.current.loading).toBe(false);

    let refreshPromise = Promise.resolve();
    act(() => {
      refreshPromise = result.current.refetch({ background: true });
    });
    await act(async () => {
      await result.current.updateStatus("message-1", "in_progress");
    });

    expect(result.current.messages[0]?.status).toBe("in_progress");

    await act(async () => {
      resolveList({ data: { messages: [message({ status: "open" })] }, error: null });
      await refreshPromise;
    });
    expect(result.current.messages[0]?.status).toBe("in_progress");
  });
});