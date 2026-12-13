// @vitest-environment jsdom
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { state, invokeApi } = vi.hoisted(() => ({
  state: {
    privateChildren: [{
      id: "private-child-1",
      name: "ילדה פרטית",
      age: 7,
      therapist_id: "therapist-1",
      created_at: "2026-12-01T00:00:00.000Z",
      schedule: [],
    }],
    workspaceResult: {
      data: {
        organization: { id: "org-1", name: "גן שקד" },
        children: [{ id: "org-child-1", name: "ת.מ.", age: 5 }],
      } as any,
      error: null as Error | null,
    },
  },
  invokeApi: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const query: Record<string, unknown> = {};
      query.select = vi.fn(() => query);
      query.eq = vi.fn(() => query);
      query.is = vi.fn(() => query);
      query.order = vi.fn(async () => ({ data: state.privateChildren, error: null }));
      return query;
    }),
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
    data: [{
      id: "private-child-1",
      name: "ילדה פרטית",
      therapistId: "therapist-1",
      schedule: [],
      organizationId: undefined,
    }],
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));

import { useCalendarChildren } from "@/hooks/use-calendar-children";

afterEach(() => {
  cleanup();
});

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("useCalendarChildren", () => {
  it("loads authorized organization children and merges them with private children", async () => {
    invokeApi.mockResolvedValue(state.workspaceResult);
    const { result } = renderHook(() => useCalendarChildren(), { wrapper });

    await waitFor(() => {
      expect(result.current.children).toHaveLength(2);
      expect(result.current.isLoading).toBe(false);
    });

    expect(invokeApi).toHaveBeenCalledWith("school-clinic/calendar-children", {}, {
      method: "GET",
      cache: "no-store",
      query: { organization_id: "org-1" },
      organizationId: "org-1",
    });
    expect(result.current.children[1]).toMatchObject({
      id: "org-child-1",
      name: "ת.מ.",
      organizationId: "org-1",
      organizationName: "גן שקד",
      isOrganizationChild: true,
      schedule: [],
    });
  });

  it("does not expose stale organization children if the calendar endpoint denies access", async () => {
    invokeApi.mockResolvedValue({
      data: { accessDenied: true },
      error: new Error("Forbidden"),
    });
    const { result } = renderHook(() => useCalendarChildren(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.children).toHaveLength(1);
    expect(result.current.children[0].id).toBe("private-child-1");
  });
});
