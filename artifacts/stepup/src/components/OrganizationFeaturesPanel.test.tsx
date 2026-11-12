// @vitest-environment jsdom
import React, { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ invokeApi: vi.fn(), showSuccess: vi.fn(), extras: [] as any[] }));
vi.mock("@/lib/apiClient", () => ({ invokeApi: mocks.invokeApi }));
vi.mock("@/utils/toast", () => ({ showSuccess: mocks.showSuccess }));
vi.mock("@workspace/stepup-catalog/organization-capabilities", async (original) => ({
  ...await original<object>(), optionalCapabilities: mocks.extras,
}));
import { OrganizationFeaturesPanel } from "./OrganizationFeaturesPanel";
import { OrganizationCapabilityBoundary } from "@workspace/stepup-catalog/capability-boundary";
import { resolveCapabilities } from "@workspace/stepup-catalog/organization-capabilities";

beforeEach(() => { mocks.extras.splice(0); mocks.invokeApi.mockReset(); mocks.showSuccess.mockReset(); });
afterEach(cleanup);
describe("organization feature panel", () => {
  it("shows baseline and honest empty extras without invented switches", async () => {
    mocks.invokeApi.mockResolvedValue({ data: resolveCapabilities("a", {}) });
    render(<OrganizationFeaturesPanel organization={{ id: "a", name: "Organization A" }} onClose={() => {}} />);
    expect(await screen.findByText(/אין כרגע תוספות רשומות/)).toBeTruthy();
    expect(screen.getByText(/יכולות בסיס/)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("טוען הגדרות...")).toBeNull());
    expect(screen.queryByRole("switch")).toBeNull();
  });
  it("saves registered extras, reloads saved state and displays failure", async () => {
    mocks.extras.push({ key: "fixture_extra", label: "Fixture extra" });
    let enabled = false;
    mocks.invokeApi.mockImplementation(async (_route, body, options) => {
      if (options.method === "PUT") enabled = body.overrides.fixture_extra;
      return { data: resolveCapabilities("a", { fixture_extra: enabled }, mocks.extras) };
    });
    const mount = () => render(<OrganizationFeaturesPanel organization={{ id: "a", name: "Organization A" }} onClose={() => {}} />);
    mount();
    fireEvent.click(await screen.findByRole("switch"));
    fireEvent.click(screen.getByText("שמירת תוספות"));
    await waitFor(() => expect(mocks.showSuccess).toHaveBeenCalledOnce());
    expect(enabled).toBe(true);
    cleanup(); mount();
    expect((await screen.findByRole("switch") as HTMLInputElement).checked).toBe(true);
    mocks.invokeApi.mockResolvedValue({ error: { message: "Save failed" } });
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(screen.getByText("שמירת תוספות"));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(mocks.showSuccess).toHaveBeenCalledOnce();
  });
  it("never shows previous-organization extras and unmounts disabled content", () => {
    const extra = [{ key: "fixture_extra", label: "Fixture" }];
    function Content() { const [value, setValue] = useState(""); return <input aria-label="extra data" value={value} onChange={(e) => setValue(e.target.value)} />; }
    const { rerender } = render(<OrganizationCapabilityBoundary organizationId="a" capability="fixture_extra" policy={resolveCapabilities("a", { fixture_extra: true }, extra)}><Content /></OrganizationCapabilityBoundary>);
    fireEvent.change(screen.getByLabelText("extra data"), { target: { value: "A secret" } });
    rerender(<OrganizationCapabilityBoundary organizationId="b" capability="fixture_extra" policy={resolveCapabilities("a", { fixture_extra: true }, extra)}><Content /></OrganizationCapabilityBoundary>);
    expect(screen.queryByLabelText("extra data")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("לא נמחקו");
    rerender(<OrganizationCapabilityBoundary organizationId="b" capability="fixture_extra" policy={resolveCapabilities("b", { fixture_extra: true }, extra)}><Content /></OrganizationCapabilityBoundary>);
    expect((screen.getByLabelText("extra data") as HTMLInputElement).value).toBe("");
    rerender(<OrganizationCapabilityBoundary organizationId="b" capability="fixture_extra" policy={resolveCapabilities("b", { fixture_extra: false }, extra)}><Content /></OrganizationCapabilityBoundary>);
    expect(screen.queryByLabelText("extra data")).toBeNull();
  });
});
