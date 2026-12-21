// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAdminStats } from "@/hooks/use-admin-stats";
import { useAllTherapists } from "@/hooks/use-all-therapists";

const { testState } = vi.hoisted(() => ({
  testState: {
    counts: [
      { therapist_id: "therapist-a", child_count: 1 },
    ] as { therapist_id: string; child_count: number }[],
    childCountError: null as Error | null,
    apiCalls: 0,
    pwaInstallations: {
      summary: {
        totalPwaInstalledUsers: 1,
        verifiedTherapists: 2,
        iosCount: 1,
        androidCount: 0,
        desktopCount: 0,
        installationRatePercent: 50,
        adminInstalledCount: 0,
      },
      installations: [{
        user_id: "therapist-a",
        pwaInstalledAt: "2026-12-20T10:00:00.000Z",
        pwaPlatform: "ios",
        pwaLastStandaloneAt: "2026-12-21T10:00:00.000Z",
      }],
    },
  },
}));

vi.mock("@/lib/apiClient", () => ({
  invokeApi: vi.fn(async (route: string) => {
    testState.apiCalls += 1;
    if (route === "admin/pwa-installations") {
      return { data: testState.pwaInstallations, error: null };
    }
    if (testState.childCountError) {
      return { data: null, error: testState.childCountError };
    }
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
  const profileQuery = {
    order: async () => ({ data: profiles, error: null }),
  };

  return {
    supabase: {
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: (selection: string, options?: Record<string, unknown>) => {
              if (options?.count === "exact" && options.head === true) {
                return Promise.resolve({ count: profiles.length, error: null });
              }
              if (selection === "subscription_status") {
                return Promise.resolve({ data: profiles, error: null });
              }
              if (selection.startsWith("id, full_name")) {
                return {
                  order: () => ({
                    limit: async () => ({ data: profiles, error: null }),
                  }),
                };
              }
              return profileQuery;
            },
          };
        }

        if (table === "organizations") {
          return {
            select: (
              selection: string,
              options?: Record<string, unknown>,
            ) => {
              if (options?.count === "exact" && options.head === true) {
                return Promise.resolve({ count: 0, error: null });
              }
              if (selection === "id, name") {
                return {
                  in: async () => ({ data: [], error: null }),
                };
              }
              return Promise.resolve({ data: [], error: null });
            },
          };
        }

        return {
          select: async () => ({ data: [], error: null }),
        };
      },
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

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  testState.counts = [
    { therapist_id: "therapist-a", child_count: 1 },
  ];
  testState.childCountError = null;
  testState.apiCalls = 0;
  testState.pwaInstallations = {
    summary: {
      totalPwaInstalledUsers: 1,
      verifiedTherapists: 2,
      iosCount: 1,
      androidCount: 0,
      desktopCount: 0,
      installationRatePercent: 50,
      adminInstalledCount: 0,
    },
    installations: [{
      user_id: "therapist-a",
      pwaInstalledAt: "2026-12-20T10:00:00.000Z",
      pwaPlatform: "ios",
      pwaLastStandaloneAt: "2026-12-21T10:00:00.000Z",
    }],
  };
});

describe("admin therapist child-count refresh", () => {
  it("refreshes all therapists' counts when the admin returns to the window", async () => {
    const { result } = renderHook(() => useAllTherapists());

    await waitFor(() => {
      expect(result.current.therapists).toHaveLength(2);
      expect(result.current.therapists[0].child_count).toBe(1);
      expect(result.current.therapists[1].child_count).toBe(0);
      expect(result.current.therapists[0].pwaPlatform).toBe("ios");
      expect(result.current.therapists[0].pwaInstalledAt).toBe("2026-12-20T10:00:00.000Z");
      expect(result.current.pwaSummary?.iosCount).toBe(1);
      expect(result.current.pwaTelemetryAvailable).toBe(true);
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

describe("admin therapist child-count availability", () => {
  it("reports unavailable counts after a failed request and recovers on retry", async () => {
    testState.childCountError = new Error("service unavailable");
    const { result } = renderHook(() => useAdminStats());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.stats).toBeNull();
    expect(result.current.error).toBe(
      "נתוני המטופלים אינם זמינים כרגע. נסו שוב.",
    );

    testState.childCountError = null;
    testState.counts = [
      { therapist_id: "therapist-a", child_count: 2 },
      { therapist_id: "therapist-b", child_count: 1 },
    ];
    await act(async () => {
      await result.current.refetch();
    });

    await waitFor(() => {
      expect(result.current.error).toBeNull();
      expect(result.current.stats?.totalChildren).toBe(3);
    });
  });
});