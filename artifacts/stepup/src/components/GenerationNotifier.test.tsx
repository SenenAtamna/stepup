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
          title: "סיכום הטיפול מוכן",
          message: "סיכום הטיפול מוכן לצפייה.",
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
    fireEvent.click(screen.getByRole("button", { name: "תהליכי יצירה" }));
    expect(await screen.findByText("סיכום הטיפול מוכן לצפייה.")).toBeTruthy();

    const toastOptions = mocks.toastSuccess.mock.calls[0][1];
    expect(toastOptions.action.label).toBe("לצפייה");
    toastOptions.action.onClick();
    await waitFor(() => expect(screen.getByTestId("current-path").textContent).toBe(targetRoute));
    expect(mocks.markAIGenerationJobRead).toHaveBeenCalledWith(jobId);
  });

  it("keeps completion details visible without showing a toast over an open bell", async () => {
    mocks.overviewQueue.push(
      { jobs: [], notifications: [], unreadCount: 0 },
      {
        jobs: [{ jobId: "job-2", status: "done" }],
        notifications: [{
          id: "notification-2",
          jobId: "job-2",
          kind: "ready",
          title: "תוכנית העבודה השנתית מוכנה",
          message: "תוכנית העבודה השנתית מוכנה לצפייה.",
          targetRoute: "/child/cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          isRead: false,
          createdAt: new Date().toISOString(),
        }],
        unreadCount: 1,
      },
    );
    renderNotifier();

    await waitFor(() => expect(mocks.fetchAIGenerationOverview).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "תהליכי יצירה" }));
    act(() => window.dispatchEvent(new CustomEvent("stepup:ai-job-started")));

    expect(await screen.findByText("תוכנית העבודה השנתית מוכנה לצפייה.")).toBeTruthy();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("shows the actionable profession mismatch and forwards its safe code", async () => {
    const jobId = "annual-plan-job";
    const mismatchMessage = "פרופיל הילד/ה שמור תחת מקצוע שונה מהמקצוע בפרופיל האישי שלך. יש לפתוח את הפרופיל המקצועי שלי ולשמור אותו מחדש כדי ליישר את המקצוע.";
    let completionDetail: any;
    const onCompleted = (event: Event) => {
      completionDetail = (event as CustomEvent).detail;
    };
    window.addEventListener("stepup:ai-job-completed", onCompleted);
    mocks.overviewQueue.push(
      { jobs: [], notifications: [], unreadCount: 0 },
      {
        jobs: [{ jobId, status: "failed" }],
        notifications: [{
          id: "profession-mismatch-notification",
          jobId,
          kind: "error",
          errorCode: "profile_profession_mismatch",
          title: "נדרשת התאמת מקצוע בפרופיל",
          message: "היצירה לא הושלמה. אפשר לנסות שוב מתוך התיק.",
          targetRoute: null,
          isRead: false,
          createdAt: new Date().toISOString(),
        }],
        unreadCount: 1,
      },
    );
    renderNotifier();

    await waitFor(() => expect(mocks.fetchAIGenerationOverview).toHaveBeenCalledTimes(1));
    act(() => window.dispatchEvent(new CustomEvent("stepup:ai-job-started")));

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1));
    expect(mocks.toastError.mock.calls[0][0]).toBe(mismatchMessage);
    expect(completionDetail).toEqual({
      jobId,
      kind: "error",
      errorCode: "profile_profession_mismatch",
    });
    window.removeEventListener("stepup:ai-job-completed", onCompleted);
  });

  it("hides retry button and shows Hebrew guidance for non-retryable child_profile_incomplete", async () => {
    const targetRoute = "/child/cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    mocks.overviewQueue.push({
      jobs: [{
        jobId: "job-incomplete",
        status: "failed",
        errorCode: "child_profile_incomplete",
        httpStatus: 422,
        retryable: false,
      }],
      notifications: [{
        id: "notif-incomplete",
        jobId: "job-incomplete",
        kind: "error",
        errorCode: "child_profile_incomplete",
        httpStatus: 422,
        retryable: false,
        title: "נדרש להשלים את פרופיל הילד/ה",
        message: "שגיאה כללית",
        targetRoute,
        isRead: false,
        createdAt: new Date().toISOString(),
      }],
      unreadCount: 1,
    });
    renderNotifier();

    await waitFor(() => expect(mocks.fetchAIGenerationOverview).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "תהליכי יצירה" }));

    expect(
      await screen.findByText("חסרים פרטי חובה בפרופיל הילד/ה. יש להשלים את פרטי התיק ולהפעיל מחדש."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "פתיחה" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "נסה שוב מאותו מידע" })).toBeNull();
  });

  it("shows retry button and Hebrew message for retryable 503 / restart_requires_retry errors", async () => {
    const targetRoute = "/child/cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    mocks.overviewQueue.push({
      jobs: [{
        jobId: "job-restart",
        status: "failed",
        errorCode: "restart_requires_retry",
        httpStatus: 503,
        retryable: true,
      }],
      notifications: [{
        id: "notif-restart",
        jobId: "job-restart",
        kind: "error",
        errorCode: "restart_requires_retry",
        httpStatus: 503,
        retryable: true,
        title: "התהליך הופסק עקב אתחול זמני",
        message: "שגיאה זמנית",
        targetRoute,
        isRead: false,
        createdAt: new Date().toISOString(),
      }],
      unreadCount: 1,
    });
    renderNotifier();

    await waitFor(() => expect(mocks.fetchAIGenerationOverview).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "תהליכי יצירה" }));

    expect(
      await screen.findByText("התהליך הופסק עקב אתחול זמני של השרת. אפשר לנסות שוב מאותו מידע."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "פתיחה" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "נסה שוב מאותו מידע" })).toBeTruthy();
  });

  it("surfaces fallback draft notice and full-AI retry button when usedFallback is true", async () => {
    const targetRoute = "/child/cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    mocks.retryAIGenerationJob.mockResolvedValue({ jobId: "job-fallback-retried", status: "queued" });
    mocks.overviewQueue.push({
      jobs: [{
        jobId: "job-fallback",
        status: "done",
        usedFallback: true,
      }],
      notifications: [{
        id: "notif-fallback",
        jobId: "job-fallback",
        kind: "ready",
        usedFallback: true,
        title: "סיכום הטיפול מוכן",
        message: "הוכנה טיוטת גיבוי מובנית עבור סיכום הטיפול.",
        targetRoute,
        isRead: false,
        createdAt: new Date().toISOString(),
      }],
      unreadCount: 1,
    });
    renderNotifier();

    await waitFor(() => expect(mocks.fetchAIGenerationOverview).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "תהליכי יצירה" }));

    expect(
      await screen.findByText("התוצאה היא טיוטת גיבוי מובנית, ולא יצירת AI מלאה."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "פתיחה" })).toBeTruthy();
    const retryButton = screen.getByRole("button", { name: "נסה שוב ב-AI מלא" });
    fireEvent.click(retryButton);
    await waitFor(() => expect(mocks.retryAIGenerationJob).toHaveBeenCalledWith("job-fallback"));
  });
});
