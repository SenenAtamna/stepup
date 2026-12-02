import "@testing-library/jest-dom/vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OrganizationClassesPanel } from "./OrganizationClassesPanel";
import type { OrganizationClassRecord } from "@/lib/schoolClinicApi";

const activeClass: OrganizationClassRecord = {
  id: "class-active",
  name: "כיתה א",
  normalizedName: "כיתה א",
  kind: "class",
  schoolYear: "2026-2027",
  isActive: true,
  childCount: 3,
  createdAt: "2026-12-02T00:00:00.000Z",
  updatedAt: "2026-12-02T00:00:00.000Z",
};

const archivedGroup: OrganizationClassRecord = {
  ...activeClass,
  id: "group-archived",
  name: "קבוצת גן",
  normalizedName: "קבוצת גן",
  kind: "group",
  schoolYear: null,
  isActive: false,
  childCount: 0,
};

afterEach(() => cleanup());

describe("organization class management", () => {
  it("shows active and archived classes, supports adding, editing and restoring", async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    render(
      <OrganizationClassesPanel
        classes={[activeClass, archivedGroup]}
        setupRequired={false}
        onCreate={onCreate}
        onUpdate={onUpdate}
      />,
    );

    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("מאורכבת")).toBeTruthy();
    expect(screen.getByText("0")).toBeTruthy();

    fireEvent.click(screen.getByTestId("button-add-organization-class"));
    const createForm = screen.getByTestId("form-create-organization-class");
    fireEvent.change(within(createForm).getByTestId("form-create-organization-class-name"), { target: { value: "קבוצת שפה" } });
    fireEvent.change(within(createForm).getByTestId("form-create-organization-class-kind"), { target: { value: "group" } });
    fireEvent.change(within(createForm).getByTestId("form-create-organization-class-year"), { target: { value: "2026-2027" } });
    fireEvent.click(within(createForm).getByTestId("form-create-organization-class-save"));
    await waitFor(() => expect(onCreate).toHaveBeenCalledWith({
      name: "קבוצת שפה",
      kind: "group",
      schoolYear: "2026-2027",
    }));

    fireEvent.click(screen.getByTestId("button-toggle-organization-class-group-archived"));
    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith("group-archived", { isActive: true }));

    fireEvent.click(screen.getByTestId("button-edit-organization-class-class-active"));
    const editForm = screen.getByTestId("form-edit-organization-class-class-active");
    fireEvent.change(within(editForm).getByTestId("form-edit-organization-class-class-active-name"), {
      target: { value: "כיתה א מעודכנת" },
    });
    fireEvent.click(within(editForm).getByTestId("form-edit-organization-class-class-active-save"));
    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith("class-active", {
      name: "כיתה א מעודכנת",
      kind: "class",
      schoolYear: "2026-2027",
    }));
  });

  it("keeps class management disabled until the forward migration is applied", () => {
    render(
      <OrganizationClassesPanel
        classes={[]}
        setupRequired
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
      />,
    );
    expect(screen.getByTestId("organization-classes-setup-required")).toBeTruthy();
    expect(screen.queryByTestId("button-add-organization-class")).toBeNull();
  });
});
