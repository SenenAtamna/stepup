// @vitest-environment jsdom
import React from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminActivationFunnel } from "@/components/admin/AdminActivationFunnel";
import { invokeApi } from "@/lib/apiClient";

vi.mock("@/lib/apiClient", () => ({ invokeApi: vi.fn() }));

describe("AdminActivationFunnel", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows aggregate counts and Hebrew conversion labels without individual records", async () => {
    vi.mocked(invokeApi).mockResolvedValue({
      data: {
        counts: {
          registeredUsers: 10,
          addedChildUsers: 8,
          documentedTreatmentUsers: 4,
          eligibleForSevenDayReturnUsers: 3,
          returnedAfterSevenDaysUsers: 2,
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
    expect(screen.getByText("חזרו אחרי 7 ימים")).toBeTruthy();
    expect(screen.getByText("80%")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
    expect(screen.getByText("67%")).toBeTruthy();
    expect(screen.getByTestId("activation-funnel-definition").textContent).toContain("הגדרת חזרה מצטברת.");
    expect(invokeApi).toHaveBeenCalledWith("admin/activation-funnel", {}, { method: "GET" });

    const renderedText = screen.getByTestId("admin-activation-funnel").textContent || "";
    expect(renderedText).not.toMatch(/@|מטופל\/ת|אבחנה|ילד-123|user-a/i);
  });
});
