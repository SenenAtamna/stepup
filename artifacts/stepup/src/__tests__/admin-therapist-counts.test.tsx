// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { testState } = vi.hoisted(() => ({
  testState: {
    counts: [
      { therapist_id: "therapist-a", child_count: 1 },
    ] as { therapist_id: string; child_count: number }[],
    apiCalls: 0,
  },
}));

vi.mock("@/lib/apiClient", () => ({
  invokeApi: vi.fn(async () => {
    testState.apiCalls += 1;
    return { data: { counts: testState.counts }, error: null };
  }),
}));

vi.mock("@/lib/supabase", () => {
  const profiles = [
    {
      id: "therapist-a",
      full_name: "מטפל א",
      id_number: "111",
      profession: "קלינאות תקשורת",
      institution: "",
      created_at: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "therapist-b",
      full_name: "מטפל ב",
      id_number: "222",
      profession: "ריפוי בעיסוק",
      institution: "",
      created_at: "2026-01-01T00:00:00.000Z",
    },
  ];

  return {
    supabase: {
      from: (table: string) => ({
        select: () =>
          table === "profiles"
            ? { order: async () => ({ data: profiles, error: null }) }
            : { data: [], error: null },
      }),
      channel: () => {
        const channel = {
          on: () => channel,
          subscribe: () => channel,
        };
        return channel;
      },
      removeChannel: vi.fn(),
    },
  };
});

import { useAllTherapists } from "@/hooks/use-all-therapists";

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  testState.counts = [
    { therapist_id: "therapist-a", child_count: 1 },
  ];
  testState.apiCalls = 0;
});

describe("admin therapist child-count refresh", () => {
  it("refreshes all therapists' counts when the admin returns to the window", async () => {
    const { result } = renderHook(() => useAllTherapists());

    await waitFor(() => {
      expect(result.current.therapists).toHaveLength(2);
      expect(result.current.therapists[0].child_count).toBe(1);
      expect(result.current.therapists[1].child_count).toBe(0);
    });

    testState.counts = [
      { therapist_id: "therapist-a", child_count: 2 },
      { therapist_id: "therapist-b", child_count: 1 },
    ];
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    await waitFor(() => {
      expect(result.current.therapists[0].child_count).toBe(2);
      expect(result.current.therapists[1].child_count).toBe(1);
    });

    testState.counts = [{ therapist_id: "therapist-b", child_count: 1 }];
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    await waitFor(() => {
      expect(result.current.therapists[0].child_count).toBe(0);
      expect(result.current.therapists[1].child_count).toBe(1);
    });
    expect(testState.apiCalls).toBeGreaterThanOrEqual(3);
  });
});