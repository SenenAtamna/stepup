// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSupportMessages } from "@/hooks/use-support-messages";
import type { AdminSupportMessage } from "@/lib/models";

const { invokeApi } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "therapist-1" } }),
}));

const message: AdminSupportMessage = {
  id: "message-1",
  subject: "עזרה",
  content: "תוכן",
  status: "open",
  created_at: "2026-09-12T10:00:00.000Z",
  replies: [
    {
      id: "reply-1",
      message_id: "message-1",
      admin_id: "admin-1",
      content: "תשובה",
      created_at: "2026-09-12T10:05:00.000Z",
    },
  ],
};

describe("useSupportMessages", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers();
    localStorage.clear();
    invokeApi.mockResolvedValue({ data: { messages: [message] }, error: null });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("counts manager replies and persists only reply IDs when the thread is read", async () => {
    const { result } = renderHook(() => useSupportMessages(true));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.unreadReplyCount).toBe(1);

    act(() => {
      result.current.markMessageRead("message-1");
    });

    expect(result.current.unreadReplyCount).toBe(0);
    expect(JSON.parse(localStorage.getItem("stepup_support_read_replies:therapist-1") || "[]")).toEqual([
      "reply-1",
    ]);
  });
});