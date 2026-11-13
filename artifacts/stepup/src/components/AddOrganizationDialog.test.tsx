// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  invokeApi: vi.fn(),
  logAuditAction: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({ supabase: { from: mocks.from } }));
vi.mock("@/lib/apiClient", () => ({ invokeApi: mocks.invokeApi }));
vi.mock("@/lib/audit", () => ({ logAuditAction: mocks.logAuditAction }));
vi.mock("@/utils/toast", () => ({
  showError: mocks.showError,
  showSuccess: mocks.showSuccess,
}));

import { AddOrganizationDialog } from "./AddOrganizationDialog";

function setupOrganizationInsert() {
  const single = vi.fn().mockResolvedValue({ data: { id: "org-1" }, error: null });
  const select = vi.fn(() => ({ single }));
  const insert = vi.fn(() => ({ select }));
  mocks.from.mockReturnValue({ insert });
  return { insert };
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  mocks.from.mockReset();
  mocks.invokeApi.mockReset().mockResolvedValue({ data: { success: true }, error: null });
  mocks.logAuditAction.mockReset().mockResolvedValue(undefined);
  mocks.showError.mockReset();
  mocks.showSuccess.mockReset();
});

afterEach(cleanup);

describe("add organization education settings", () => {
  it("requires a school framework and saves all selected frameworks at creation", async () => {
    const onSuccess = vi.fn();
    const { insert } = setupOrganizationInsert();
    render(<AddOrganizationDialog onSuccess={onSuccess} />);

    fireEvent.click(screen.getByRole("button", { name: "הוסף ארגון חדש" }));
    fireEvent.change(screen.getByLabelText("שם ארגון"), { target: { value: "גן בדיקה" } });
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: "גן / בית ספר" }));
    expect(await screen.findByText("מסגרות חינוכיות בארגון *")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("שם מנהל/ת בית הספר או הקליניקה"), { target: { value: "מנהלת בדיקה" } });
    fireEvent.change(screen.getByLabelText("אימייל כניסה של מנהל/ת הארגון"), { target: { value: "manager@example.com" } });
    fireEvent.change(screen.getByLabelText("סיסמה ראשונית"), { target: { value: "Password123" } });
    fireEvent.change(screen.getByLabelText("אימות סיסמה ראשונית"), { target: { value: "Password123" } });
    fireEvent.click(screen.getByRole("button", { name: "צור ארגון והגדר מסגרות" }));

    expect(mocks.showError).toHaveBeenCalledWith("יש לבחור לפחות מסגרת חינוכית אחת לגן או לבית הספר");
    expect(mocks.from).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("checkbox-organization-setting-special_ed_kindergarten"));
    fireEvent.click(screen.getByTestId("checkbox-organization-setting-mainstream_institutional_inclusion"));
    fireEvent.click(screen.getByRole("button", { name: "צור ארגון והגדר מסגרות" }));

    await waitFor(() => expect(mocks.invokeApi).toHaveBeenCalledWith(
      "admin/create-organization-manager",
      expect.objectContaining({
        organization_id: "org-1",
        enabled_setting_types: ["special_ed_kindergarten", "mainstream_institutional_inclusion"],
      }),
    ));
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ type: "school" }));
    expect(onSuccess).toHaveBeenCalledOnce();
  });
});
