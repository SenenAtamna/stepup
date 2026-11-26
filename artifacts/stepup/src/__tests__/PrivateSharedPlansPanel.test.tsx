// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invokeApi, downloadApiBlob, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  downloadApiBlob: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi, downloadApiBlob }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));

import { PrivateSharedPlansPanel } from "@/components/PrivateSharedPlansPanel";

function useResponses(settingType: string | null, plans: Record<string, unknown>[] = []) {
  invokeApi.mockImplementation(async (path: string, _body: unknown, options?: Record<string, unknown>) => {
    if (path === "private-plans/settings") {
      return {
        data: {
          settings: settingType ? [{ school_year: "2026-2027", setting_type: settingType }] : [],
        },
        error: null,
      };
    }
    if (path === "private-plans" && options?.method === "GET") {
      return {
        data: {
          owner: true,
          permission: "owner",
          canReview: false,
          setting: settingType ? { school_year: "2026-2027", setting_type: settingType } : null,
          plans,
          teamMembers: [],
        },
        error: null,
      };
    }
    if (path === "private-plans/access") return { data: { access: [] }, error: null };
    return { data: {}, error: null };
  });
}

describe("private shared plan setting gates", () => {
  let originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    originalInnerWidth = window.innerWidth;
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: originalInnerWidth });
  });

  it("does not infer a plan when the annual setting is unspecified", async () => {
    useResponses(null);
    render(<PrivateSharedPlansPanel childId="child-1" childName="ילד/ה" therapistProfession="גננת" initialSchoolYear="2026-2027" />);

    expect(await screen.findByText(/לא הוגדרה מסגרת לשנה הזו/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "יצירת טיוטה" })).toBeNull();
    expect(screen.queryByTestId("private-plan-tab-tahi")).toBeNull();
  });

  it("blocks plan creation for an explicitly selected but unsupported setting", async () => {
    useResponses("special_ed_school");
    render(<PrivateSharedPlansPanel childId="child-1" childName="ילד/ה" therapistProfession="גננת" initialSchoolYear="2026-2027" />);

    expect(await screen.findByText(/המסגרת שנבחרה אינה נתמכת כרגע/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "יצירת טיוטה" })).toBeNull();
    expect(screen.queryByTestId("private-plan-tab-tala")).toBeNull();
  });

  it("keeps approved and returned review dates and plan actions readable at a narrow viewport", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 320 });
    useResponses("mainstream_personal_eligibility", [
      {
        id: "narrow-approved-plan",
        school_year: "2026-2027",
        setting_type: "mainstream_personal_eligibility",
        period: "beginning",
        plan_type: "shared_tahi",
        status: "approved",
        content: { values: {} },
        version: 2,
        reviewed_at: "2026-06-09T12:00:00.000Z",
        canEdit: false,
        canManage: true,
        contributors: [],
      },
      {
        id: "narrow-returned-plan",
        school_year: "2026-2027",
        setting_type: "mainstream_personal_eligibility",
        period: "beginning",
        plan_type: "shared_tahi",
        status: "returned",
        content: { values: {} },
        version: 3,
        reviewed_at: "2026-06-10T12:00:00.000Z",
        canEdit: true,
        canManage: true,
        contributors: [],
      },
    ]);
    render(<PrivateSharedPlansPanel childId="child-1" childName="ילד/ה" therapistProfession="גננת" initialSchoolYear="2026-2027" />);

    const approvedCard = await screen.findByTestId("card-private-plan-narrow-approved-plan");
    const returnedCard = screen.getByTestId("card-private-plan-narrow-returned-plan");
    expect(window.innerWidth).toBe(320);
    for (const [card, dateId, status, dateText] of [
      [approvedCard, "text-plan-review-date-narrow-approved-plan", "אושרה", "09/06/2026"],
      [returnedCard, "text-plan-review-date-narrow-returned-plan", "הוחזרה לתיקון", "10/06/2026"],
    ] as const) {
      expect(card.className).toContain("flex-col");
      expect(card.textContent).toContain(status);
      expect(within(card).getByTestId(dateId).textContent).toContain(dateText);
      expect(within(card).getByTestId(dateId).querySelector("time")?.getAttribute("dir")).toBe("ltr");
      expect(within(card).getByRole("button", { name: "פתיחה" }).hasAttribute("disabled")).toBe(false);
      expect(within(card).getByRole("button", { name: "הורדת Word" }).hasAttribute("disabled")).toBe(false);
    }

    fireEvent.click(within(approvedCard).getByRole("button", { name: "פתיחה" }));
    expect(await screen.findByText("התוכנית אושרה ונשמרה כגרסה סופית.")).toBeTruthy();
  });

  it("shows reviewer details and return notes only for reviewed decisions", async () => {
    useResponses("mainstream_personal_eligibility", [
      {
        id: "approved-plan",
        school_year: "2026-2027",
        setting_type: "mainstream_personal_eligibility",
        period: "beginning",
        plan_type: "shared_tahi",
        status: "approved",
        content: { values: {} },
        version: 2,
        reviewed_at: "2026-06-09T12:00:00.000Z",
        review_note: null,
        reviewer: { full_name: "ד״ר נועה כהן", profession: "פסיכולוגית" },
        canEdit: false,
        canManage: true,
        contributors: [],
      },
      {
        id: "returned-plan",
        school_year: "2026-2027",
        setting_type: "mainstream_personal_eligibility",
        period: "beginning",
        plan_type: "shared_tahi",
        status: "returned",
        content: { values: {} },
        version: 3,
        reviewed_at: "2026-06-10T12:00:00.000Z",
        review_note: "יש להוסיף מקור תיעוד.",
        reviewer: { full_name: "מר יואב לוי", profession: "קלינאי תקשורת" },
        reviewHistory: [{
          id: "review-returned-1",
          decision: "return",
          reviewer_id: "reviewer-1",
          reviewer_name: "מר יואב לוי",
          reviewer_profession: "קלינאי תקשורת",
          note: "יש להוסיף מקור תיעוד.",
          reviewed_at: "2026-11-20T10:30:00.000Z",
        }],
        canEdit: true,
        canManage: true,
        contributors: [],
      },
      {
        id: "locked-approved-plan",
        school_year: "2026-2027",
        setting_type: "mainstream_personal_eligibility",
        period: "beginning",
        plan_type: "shared_tahi",
        status: "locked",
        reviewStatus: "approved",
        content: { values: {} },
        version: 3,
        review_note: null,
        reviewer: { full_name: "ד״ר נועה כהן", profession: "פסיכולוגית" },
        canEdit: false,
        canManage: true,
        contributors: [],
      },
      {
        id: "locked-returned-plan",
        school_year: "2026-2027",
        setting_type: "mainstream_personal_eligibility",
        period: "beginning",
        plan_type: "shared_tahi",
        status: "locked",
        reviewStatus: "returned",
        content: { values: {} },
        version: 4,
        review_note: "יש להוסיף מקור תיעוד.",
        reviewer: { full_name: "מר יואב לוי", profession: "קלינאי תקשורת" },
        canEdit: false,
        canManage: true,
        contributors: [],
      },
      {
        id: "locked-draft-plan",
        school_year: "2026-2027",
        setting_type: "mainstream_personal_eligibility",
        period: "beginning",
        plan_type: "shared_tahi",
        status: "locked",
        reviewStatus: null,
        content: { values: {} },
        version: 1,
        review_note: "הערה ישנה שאסור להציג כהחלטה",
        reviewer: { full_name: "בודק/ת", profession: "מקצוע" },
        canEdit: false,
        canManage: true,
        contributors: [],
      },
      ...(["draft", "submitted"] as const).map((status) => ({
        id: `${status}-plan`,
        school_year: "2026-2027",
        setting_type: "mainstream_personal_eligibility",
        period: "beginning",
        plan_type: "shared_tahi",
        status,
        content: { values: {} },
        version: 1,
        reviewed_at: "2026-06-11T12:00:00.000Z",
        review_note: "הערה ישנה שאסור להציג כהחלטה",
        reviewer: { full_name: "בודק/ת", profession: "מקצוע" },
        canEdit: status === "draft",
        canManage: true,
        contributors: [],
      })),
    ]);
    render(<PrivateSharedPlansPanel childId="child-1" childName="ילד/ה" therapistProfession="גננת" initialSchoolYear="2026-2027" />);

    expect((await screen.findByTestId("text-plan-reviewer-approved-plan")).textContent)
      .toContain("ד״ר נועה כהן · פסיכולוגית");
    expect(screen.getByTestId("text-plan-review-date-approved-plan").textContent)
      .toContain("09/06/2026");
    expect(screen.getByTestId("text-plan-reviewer-returned-plan").textContent)
      .toContain("מר יואב לוי · קלינאי תקשורת");
    expect(screen.getByTestId("text-plan-review-date-returned-plan").textContent)
      .toContain("10/06/2026");
    expect(screen.getByTestId("text-plan-review-note-returned-plan").textContent)
      .toContain("יש להוסיף מקור תיעוד.");
    expect(screen.getByTestId("private-plan-review-history-returned-plan").textContent)
      .toContain("מר יואב לוי · קלינאי תקשורת");
    expect(screen.getByTestId("private-plan-review-history-returned-plan").textContent)
      .toContain("הערה: יש להוסיף מקור תיעוד.");
    expect(screen.getByTestId("text-plan-reviewer-locked-approved-plan").textContent)
      .toContain("ד״ר נועה כהן · פסיכולוגית");
    expect(screen.getByTestId("text-plan-reviewer-locked-returned-plan").textContent)
      .toContain("מר יואב לוי · קלינאי תקשורת");
    expect(screen.getByTestId("text-plan-review-note-locked-returned-plan").textContent)
      .toContain("יש להוסיף מקור תיעוד.");
    expect(screen.queryByTestId("text-plan-reviewer-locked-draft-plan")).toBeNull();
    expect(screen.queryByTestId("text-plan-review-note-locked-draft-plan")).toBeNull();
    expect(screen.queryByTestId("text-plan-reviewer-draft-plan")).toBeNull();
    expect(screen.queryByTestId("text-plan-review-date-draft-plan")).toBeNull();
    expect(screen.queryByTestId("text-plan-review-note-draft-plan")).toBeNull();
    expect(screen.queryByTestId("text-plan-reviewer-submitted-plan")).toBeNull();
    expect(screen.queryByTestId("text-plan-review-date-submitted-plan")).toBeNull();
    expect(screen.queryByTestId("text-plan-review-note-submitted-plan")).toBeNull();
  });
});
