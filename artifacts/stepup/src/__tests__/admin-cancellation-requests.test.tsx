// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const { invokeApi, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));

import { AdminCancellationRequests } from "@/components/admin/AdminCancellationRequests";

const requestRecord = {
  id: "request-1",
  user_id: "user-1",
  organization_id: null,
  request_type: "subscription",
  details: null,
  status: "pending",
  requested_at: "2026-11-21T12:00:00.000Z",
  resolved_at: null,
  admin_notes: null,
  full_name: "משתמש בדיקה",
  email: "user@example.test",
};

beforeEach(() => {
  cleanup();
  invokeApi.mockReset();
  showError.mockReset();
  showSuccess.mockReset();
  invokeApi.mockImplementation(async (route: string, body?: Record<string, unknown>, options?: { method?: string }) => {
    if (route === "admin/cancellation-requests") {
      if (options?.method !== "GET") {
        return {
          data: {
            request: { id: "request-1", status: body?.status },
            subscription_changed: false,
          },
          error: null,
        };
      }
      return { data: { requests: [requestRecord] }, error: null };
    }
    return { data: null, error: new Error("unexpected route") };
  });
});

afterEach(cleanup);

describe("admin cancellation queue", () => {
  it("allows staff to move a request into handling without automatically canceling anything", async () => {
    render(<AdminCancellationRequests />);

    expect(await screen.findByText("משתמש בדיקה")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "תחילת טיפול" }));
    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("admin/cancellation-requests", {
        request_id: "request-1",
        status: "processing",
      });
    });
    expect(showSuccess).toHaveBeenCalledWith("סטטוס הבקשה עודכן; לא בוצע ביטול אוטומטי");
  });
});
