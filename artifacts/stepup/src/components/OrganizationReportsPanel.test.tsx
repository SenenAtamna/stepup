// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi: mocks.invokeApi }));
vi.mock("@/utils/toast", () => ({
  showError: mocks.showError,
  showSuccess: mocks.showSuccess,
}));

import { OrganizationReportsPanel } from "./OrganizationReportsPanel";

const reports = [
  {
    id: "report-owner",
    type: "summary",
    title: "סיכום טיפול",
    content: { summary: "סיכום המבוסס על תיעוד התיק." },
    therapistProfession: "ריפוי בעיסוק",
    therapistName: "מטפלת א",
    createdAt: "2026-09-24T10:00:00.000Z",
    documentReady: true,
    canRetryDelivery: true,
    delivery: {
      id: "delivery-owner",
      reportId: "report-owner",
      status: "failed",
      sentAt: null,
      expiresAt: null,
      attemptCount: 3,
    },
  },
  {
    id: "report-other",
    type: "progress",
    title: "עדכון להורים",
    content: { summary: "עדכון נוסף." },
    therapistProfession: "קלינאות תקשורת",
    therapistName: "מטפל ב",
    createdAt: "2026-09-23T10:00:00.000Z",
    documentReady: true,
    canRetryDelivery: false,
    delivery: null,
  },
];

describe("OrganizationReportsPanel", () => {
  beforeEach(() => {
    mocks.invokeApi.mockReset();
    mocks.showError.mockReset();
    mocks.showSuccess.mockReset();
    mocks.invokeApi.mockImplementation(async (path: string, _body: unknown, options: { method?: string }) => {
      if (options.method === "GET") return { data: { reports }, error: null };
      if (path.endsWith("/retry-email")) {
        return {
          data: {
            delivery: {
              id: "delivery-owner",
              reportId: "report-owner",
              status: "pending",
              sentAt: null,
              expiresAt: null,
              attemptCount: 0,
            },
          },
          error: null,
        };
      }
      return { data: null, error: null };
    });
  });

  afterEach(() => cleanup());

  it("retries secure delivery only for the therapist who authored the report", async () => {
    render(
      <OrganizationReportsPanel
        childId="child-1"
        childName="ילד בדיקה"
        organizationId="org-1"
        canGenerate
      />,
    );

    const retryButton = await screen.findByTestId("button-retry-organization-report-email-report-owner");
    expect(screen.queryByTestId("button-retry-organization-report-email-report-other")).toBeNull();
    expect(screen.getByTestId("organization-report-delivery-status-report-other").textContent)
      .toContain("זמין רק ליוצר/ת הדוח");

    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(mocks.invokeApi).toHaveBeenCalledWith(
        "school-clinic/children/child-1/reports/report-owner/retry-email",
        {},
        { method: "POST", organizationId: "org-1" },
      );
    });
    expect(mocks.showSuccess).toHaveBeenCalledWith("נשלח קישור מאובטח לדוא״ל חשבון המטפל/ת");
  });

  it("disables report creation without a documented session and explains the minimum", async () => {
    render(
      <OrganizationReportsPanel
        childId="child-1"
        childName="ילד בדיקה"
        organizationId="org-1"
        canGenerate
        documentedSessionCount={0}
      />,
    );

    expect(await screen.findByTestId("organization-report-session-count-empty")).toBeTruthy();
    expect(screen.getByTestId("button-generate-organization-summary").hasAttribute("disabled")).toBe(true);
    expect(screen.getByTestId("button-generate-organization-parent-update").hasAttribute("disabled")).toBe(true);
  });

  it("allows a short report with one or two sessions and displays its evidence limit", async () => {
    render(
      <OrganizationReportsPanel
        childId="child-1"
        childName="ילד בדיקה"
        organizationId="org-1"
        canGenerate
        documentedSessionCount={2}
      />,
    );

    expect(await screen.findByTestId("organization-report-session-count-limited")).toBeTruthy();
    expect(screen.getByTestId("button-generate-organization-summary").hasAttribute("disabled")).toBe(false);
  });
});