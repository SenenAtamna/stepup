// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminActivationFunnel } from "@/components/admin/AdminActivationFunnel";
import { invokeApi } from "@/lib/apiClient";

vi.mock("@/lib/apiClient", () => ({ invokeApi: vi.fn() }));

describe("AdminActivationFunnel", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("shows aggregate counts and Hebrew conversion labels without individual records", async () => {
    vi.mocked(invokeApi).mockResolvedValue({
      data: {
        counts: {
          registeredUsers: 10,
          addedChildUsers: 8,
          documentedTreatmentUsers: 4,
          createdFirstPlanUsers: 3,
          eligibleForSevenDayReturnUsers: 3,
          returnedAfterSevenDaysUsers: 2,
          medianMinutesToFirstChild: 1440,
          medianMinutesToFirstPlan: 5760,
        },
        sevenDayReturnDefinition: "הגדרת חזרה מצטברת.",
      },
      error: null,
    });

    render(<AdminActivationFunnel />);

    expect(await screen.findByText("משפך הפעלת משתמשים")).toBeTruthy();
    expect(screen.getByText("נרשמו")).toBeTruthy();
    expect(screen.getByText("הוסיפו ילד")).toBeTruthy();
    expect(screen.getByText("תיעדו טיפול")).toBeTruthy();
    expect(screen.getByText("יצרו תוכנית או תל״א ראשונה")).toBeTruthy();
    expect(screen.getByText("חזרו אחרי 7 ימים")).toBeTruthy();
    expect(screen.getByText("80%")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
    expect(screen.getByText("67%")).toBeTruthy();
    expect(screen.getByTestId("activation-funnel-time-to-child").textContent).toContain("יום אחד");
    expect(screen.getByTestId("activation-funnel-time-to-plan").textContent).toContain("4 ימים");
    expect(screen.getByTestId("activation-funnel-definition").textContent).toContain("הגדרת חזרה מצטברת.");
    expect(invokeApi).toHaveBeenCalledWith("admin/activation-funnel", {}, { method: "GET" });

    const renderedText = screen.getByTestId("admin-activation-funnel").textContent || "";
    expect(renderedText).not.toMatch(/@|מטופל\/ת|אבחנה|ילד-123|user-a/i);
  });

  it("fits the milestone cards at 390px without a wide table", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    vi.mocked(invokeApi).mockResolvedValue({
      data: {
        counts: {
          registeredUsers: 20,
          addedChildUsers: 12,
          documentedTreatmentUsers: 9,
          createdFirstPlanUsers: 6,
          eligibleForSevenDayReturnUsers: 8,
          returnedAfterSevenDaysUsers: 4,
          medianMinutesToFirstChild: 60,
          medianMinutesToFirstPlan: 5760,
        },
        sevenDayReturnDefinition: "הגדרה לדוגמה",
      },
      error: null,
    });

    const { container } = render(<AdminActivationFunnel />);

    expect(await screen.findByTestId("activation-funnel-row-plan")).toBeTruthy();
    expect(screen.getAllByTestId("activation-funnel-rows")[0].className).toContain("sm:grid-cols-2");
    expect(container.querySelector("table")).toBeNull();
    expect(container.innerHTML).not.toContain("min-w-[440px]");
  });
});
