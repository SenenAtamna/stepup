// @vitest-environment jsdom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { InstantShareCodeManager } from "@/components/InstantShareCodeManager";
import { InstantShareRedeemer } from "@/components/InstantShareRedeemer";

const api = vi.hoisted(() => ({
  createInstantShareCode: vi.fn(),
  listInstantShareCodes: vi.fn(),
  previewInstantShareCode: vi.fn(),
  redeemInstantShareCode: vi.fn(),
  revokeInstantShareCode: vi.fn(),
}));

vi.mock("@workspace/api-client-react", () => api);
vi.mock("@/utils/toast", () => ({ showError: vi.fn(), showSuccess: vi.fn() }));

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}{location.search}</output>;
}

describe("instant share codes", () => {
  beforeEach(() => {
    api.createInstantShareCode.mockReset();
    api.listInstantShareCodes.mockReset();
    api.previewInstantShareCode.mockReset();
    api.redeemInstantShareCode.mockReset();
    api.revokeInstantShareCode.mockReset();
  });
  afterEach(() => cleanup());

  it("creates a report-only code and shows it for the owner to copy or send", async () => {
    api.listInstantShareCodes.mockResolvedValue({ codes: [] });
    api.createInstantShareCode.mockResolvedValue({
      codeId: "code-id",
      code: "STP-12345678-12345678-12345678-12345678",
      expiresAt: "2026-12-07T10:30:00.000Z",
    });
    render(<InstantShareCodeManager scopeType="report_view" resourceId="report-id" childId="child-id" />);

    fireEvent.click(screen.getByTestId("button-toggle-instant-share-report-id"));
    fireEvent.click(screen.getByTestId("button-create-instant-share-report-id"));

    const generated = await screen.findByTestId("text-generated-share-code");
    expect(generated.textContent).toContain("STP-12345678-12345678-12345678-12345678");
    expect(api.createInstantShareCode).toHaveBeenCalledWith({
      scopeType: "report_view",
      resourceId: "report-id",
      childId: "child-id",
      role: "viewer",
      canReview: false,
    });
    expect(screen.queryByTestId("select-instant-share-role-report-id")).toBeNull();
  });

  it("creates a private ecological code with observation-only contribution and no review permission", async () => {
    api.listInstantShareCodes.mockResolvedValue({ codes: [] });
    api.createInstantShareCode.mockResolvedValue({
      codeId: "private-code-id",
      code: "STP-12345678-12345678-12345678-12345678",
      expiresAt: "2026-12-07T10:30:00.000Z",
    });
    render(<InstantShareCodeManager scopeType="private_ecological_tala" resourceId="child-id" childId="child-id" />);

    fireEvent.click(screen.getByTestId("button-toggle-instant-share-child-id"));
    const role = screen.getByTestId("select-instant-share-role-child-id");
    expect(role.textContent).toContain("שמירת תצפית מקצועית");
    fireEvent.change(role, { target: { value: "contributor" } });
    fireEvent.click(screen.getByTestId("button-create-instant-share-child-id"));

    await screen.findByTestId("text-generated-share-code");
    expect(api.createInstantShareCode).toHaveBeenCalledWith({
      scopeType: "private_ecological_tala",
      resourceId: "child-id",
      childId: "child-id",
      role: "contributor",
      canReview: false,
    });
    expect(screen.queryByTestId("checkbox-instant-share-review-child-id")).toBeNull();
  });

  it("previews the exact permission and opens the redeemed plan directly", async () => {
    api.previewInstantShareCode.mockResolvedValue({
      scopeType: "private_shared_plan",
      resourceId: "plan-id",
      childId: "child-id",
      childName: "שם בדיקה",
      resourceLabel: "תל״א משותפת · 2026-2027 · תחילת שנה",
      role: "contributor",
      canReview: true,
      expiresAt: "2026-12-07T10:30:00.000Z",
      inviterName: "בעל/ת התיק",
    });
    api.redeemInstantShareCode.mockResolvedValue({
      scopeType: "private_shared_plan",
      resourceId: "plan-id",
      childId: "child-id",
      accessId: "access-id",
      role: "contributor",
      canReview: true,
      redeemedAt: "2026-12-07T10:10:00.000Z",
    });
    render(
      <MemoryRouter initialEntries={["/sharing"]}>
        <Routes>
          <Route path="/sharing" element={<InstantShareRedeemer />} />
          <Route path="*" element={<CurrentPath />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByTestId("input-instant-share-code"), {
      target: { value: "stp-12345678-12345678-12345678-12345678" },
    });
    fireEvent.click(screen.getByTestId("button-preview-instant-share-code"));

    const preview = await screen.findByTestId("instant-share-preview");
    expect(preview.textContent).toContain("תרומה ועריכה");
    expect(preview.textContent).toContain("כולל בדיקה מקצועית");
    fireEvent.click(screen.getByTestId("button-redeem-instant-share-code"));
    const currentPath = await screen.findByTestId("current-path");
    expect(currentPath.textContent).toContain("/private-shared-plans?accessId=access-id");
    expect(api.redeemInstantShareCode).toHaveBeenCalledWith({
      code: "STP-12345678-12345678-12345678-12345678",
    });
  });

  it("redeems a private ecological code into only its matching workspace", async () => {
    api.previewInstantShareCode.mockResolvedValue({
      scopeType: "private_ecological_tala",
      resourceId: "child-id",
      childId: "child-id",
      childName: "ילד/ה לדוגמה",
      resourceLabel: "תל״א אקולוגית פרטית",
      role: "contributor",
      canReview: false,
      expiresAt: "2026-12-07T10:30:00.000Z",
      inviterName: "בעל/ת התיק",
    });
    api.redeemInstantShareCode.mockResolvedValue({
      scopeType: "private_ecological_tala",
      resourceId: "child-id",
      childId: "child-id",
      accessId: "private-access-id",
      role: "contributor",
      canReview: false,
      redeemedAt: "2026-12-07T10:10:00.000Z",
    });
    render(
      <MemoryRouter initialEntries={["/sharing"]}>
        <Routes>
          <Route path="/sharing" element={<InstantShareRedeemer />} />
          <Route path="*" element={<CurrentPath />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByTestId("input-instant-share-code"), {
      target: { value: "stp-12345678-12345678-12345678-12345678" },
    });
    fireEvent.click(screen.getByTestId("button-preview-instant-share-code"));
    const preview = await screen.findByTestId("instant-share-preview");
    expect(preview.textContent).toContain("תצפית מקצועית");
    fireEvent.click(screen.getByTestId("button-redeem-instant-share-code"));

    expect((await screen.findByTestId("current-path")).textContent).toContain(
      "/private-ecological/child-id?accessId=private-access-id",
    );
    expect(api.redeemInstantShareCode).toHaveBeenCalledWith({
      code: "STP-12345678-12345678-12345678-12345678",
    });
  });
});
