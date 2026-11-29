// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetchAIGenerationOverview: vi.fn(),
  markAIGenerationJobRead: vi.fn(),
  markAllAIGenerationJobsRead: vi.fn(),
  retryAIGenerationJob: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  user: { id: "therapist-1" },
  overviewQueue: [] as any[],
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: mocks.user }),
}));
vi.mock("@/lib/smartContent", () => ({
  fetchAIGenerationOverview: mocks.fetchAIGenerationOverview,
  markAIGenerationJobRead: mocks.markAIGenerationJobRead,
  markAllAIGenerationJobsRead: mocks.markAllAIGenerationJobsRead,
  retryAIGenerationJob: mocks.retryAIGenerationJob,
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: mocks.toastSuccess,
    error: mocks.toastError,
  }),
}));

import { GenerationNotifier } from "./GenerationNotifier";

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}</output>;
}

function renderNotifier() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <GenerationNotifier compact />
        <CurrentPath />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  cleanup();
  sessionStorage.clear();
  mocks.overviewQueue = [];
  mocks.fetchAIGenerationOverview.mockReset().mockImplementation(async () =>
    mocks.overviewQueue.shift() ?? { jobs: [], notifications: [], unreadCount: 0 },
  );
  mocks.markAIGenerationJobRead.mockReset().mockResolvedValue(undefined);
  mocks.markAllAIGenerationJobsRead.mockReset().mockResolvedValue(undefined);
  mocks.retryAIGenerationJob.mockReset();
  mocks.toastSuccess.mockReset();
  mocks.toastError.mockReset();
});

afterEach(() => cleanup());

describe("background AI notification bell", () => {
  it("shows a completion toast and navigates to the saved result", async () => {
    const jobId = "job-1";
    const targetRoute = "/child/cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    mocks.overviewQueue.push(
      { jobs: [{ jobId, status: "running" }], notifications: [], unreadCount: 0 },
      {
        jobs: [{ jobId, status: "completed", isRead: false }],
        notifications: [{
          id: "notification-1",
          jobId,
          kind: "ready",
          title: "סיכום הטיפול מוכנה",
          message: "סיכום הטיפול מוכנה לצפייה.",
          targetRoute,
          isRead: false,
          createdAt: new Date().toISOString(),
        }],
        unreadCount: 1,
      },
    );
    renderNotifier();

    await waitFor(() => expect(mocks.fetchAIGenerationOverview).toHaveBeenCalledTimes(1));
    act(() => window.dispatchEvent(new CustomEvent("stepup:ai-job-started")));
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText("1")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "יצירות AI" }));
    expect(await screen.findByText("סיכום הטיפול מוכנה לצפייה.")).toBeTruthy();

    const toastOptions = mocks.toastSuccess.mock.calls[0][1];
    expect(toastOptions.action.label).toBe("לצפייה");
    toastOptions.action.onClick();
    await waitFor(() => expect(screen.getByTestId("current-path").textContent).toBe(targetRoute));
    expect(mocks.markAIGenerationJobRead).toHaveBeenCalledWith(jobId);
  });
});
