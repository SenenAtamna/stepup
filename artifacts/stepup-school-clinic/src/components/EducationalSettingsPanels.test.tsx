import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({
  saveOrganization: vi.fn(),
  saveChild: vi.fn(),
}));

vi.mock("@/lib/schoolClinicApi", () => ({
  saveOrganizationEducationalSettings: api.saveOrganization,
  saveChildEducationalSetting: api.saveChild,
}));

import { ChildEducationalSettingPanel, OrganizationEducationalSettingsPanel } from "./EducationalSettingsPanels";

describe("organization educational setting selection", () => {
  beforeEach(() => {
    api.saveOrganization.mockResolvedValue({});
    api.saveChild.mockResolvedValue({});
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("lets only a manager persist the organization's enabled setting types", async () => {
    const onSaved = vi.fn(async () => undefined);
    render(<OrganizationEducationalSettingsPanel
      enabledSettingTypes={["special_ed_kindergarten"]}
      isManager
      setupRequired={false}
      onSaved={onSaved}
    />);
    fireEvent.click(screen.getByLabelText(/גן רגיל \/ כיתה רגילה — זכאות אישית/));
    fireEvent.click(screen.getByTestId("button-save-educational-settings"));
    await waitFor(() => expect(api.saveOrganization).toHaveBeenCalledWith([
      "special_ed_kindergarten",
      "mainstream_personal_eligibility",
    ]));
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("assigns a child one enabled setting for the current school year", async () => {
    const onSaved = vi.fn(async () => undefined);
    render(<ChildEducationalSettingPanel
      childId="child-1"
      childName="נועה"
      schoolYear="2026-2027"
      settingType={null}
      enabledSettingTypes={["special_ed_kindergarten", "mainstream_institutional_inclusion"]}
      isManager
      setupRequired={false}
      onSaved={onSaved}
    />);
    fireEvent.change(screen.getByTestId("select-child-educational-setting"), {
      target: { value: "mainstream_institutional_inclusion" },
    });
    fireEvent.click(screen.getByTestId("button-save-child-educational-setting"));
    await waitFor(() => expect(api.saveChild).toHaveBeenCalledWith(
      "child-1", "2026-2027", "mainstream_institutional_inclusion",
    ));
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});
