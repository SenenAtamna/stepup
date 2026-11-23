// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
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

function useResponses(settingType: string | null) {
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
          plans: [],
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
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  afterEach(cleanup);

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
});
