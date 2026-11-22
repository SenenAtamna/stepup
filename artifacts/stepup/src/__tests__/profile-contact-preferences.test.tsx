// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import ProfileSettingsDialog, { ProfileSettingsPage } from "@/components/ProfileSettingsDialog";
import { Therapist } from "@/lib/models";

const { invokeApi, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));
vi.mock("@/components/SubscriptionStatusCard", () => ({
  default: () => <div data-testid="subscription-status-test-stub" />,
}));
vi.mock("@/components/LicenseAndCancellationCard", () => ({
  LicenseAndCancellationCard: () => <div data-testid="license-card-test-stub" />,
  default: () => <div data-testid="license-card-test-stub" />,
}));

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("ResizeObserver", ResizeObserverMock);

const therapist = new Therapist({
  id: "profile-contact-test",
  name: "נועה כהן",
  profession: "פיזיותרפיה",
  phone: "0501234567",
  service_updates_consent: true,
});

beforeEach(() => {
  vi.clearAllMocks();
  invokeApi.mockImplementation(async (endpoint: string) => {
    if (endpoint === "email-marketing-preferences") {
      return { data: { subscribed: false }, error: null };
    }
    return { data: { success: true }, error: null };
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("profile contact update settings", () => {
  it("renders settings as a page and lets a therapist revoke phone-update consent", async () => {
    const onSuccess = vi.fn();
    render(
      <MemoryRouter>
        <ProfileSettingsPage therapist={therapist} onSuccess={onSuccess} />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("profile-settings-page")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByRole("heading", { name: "עדכונים במייל" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "הגדרות פרופיל מטפל" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "חזרה ללוח הבקרה" })).toHaveLength(2);
    expect(
      screen.getByRole("checkbox", {
        name: "אני מסכים/ה לקבל עדכונים במייל על חידושים ויכולות ב-STEPUP",
      }).getAttribute("data-state"),
    ).toBe("unchecked");
    const consent = await screen.findByTestId("checkbox-profile-service-updates-consent");
    expect(consent.getAttribute("aria-checked")).toBe("true");
    expect((screen.getByTestId("input-profile-phone") as HTMLInputElement).value).toBe("0501234567");

    fireEvent.click(consent);
    expect(consent.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "שמור שינויים" }));

    await waitFor(() => expect(invokeApi).toHaveBeenCalledWith(
      "profile",
      expect.objectContaining({
        phone: "0501234567",
        service_updates_consent: false,
      }),
    ));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(showSuccess).toHaveBeenCalledWith("הפרופיל עודכן בהצלחה");
    expect(invokeApi).not.toHaveBeenCalledWith(
      "email-marketing-preferences",
      expect.anything(),
      { method: "PUT" },
    );
  });

  it("navigates to the internal settings route without opening a popup", async () => {
    const windowOpen = vi.spyOn(window, "open").mockImplementation(() => null);

    function CurrentPath() {
      const { pathname } = useLocation();
      return <span data-testid="current-path">{pathname}</span>;
    }

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/dashboard" element={<ProfileSettingsDialog therapist={therapist} onSuccess={vi.fn()} />} />
          <Route path="/settings/profile" element={<div data-testid="settings-route-page">הגדרות מלאות</div>} />
        </Routes>
        <CurrentPath />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "הגדרות פרופיל" }));
    expect(await screen.findByTestId("settings-route-page")).toBeTruthy();
    expect(screen.getByTestId("current-path").textContent).toBe("/settings/profile");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(windowOpen).not.toHaveBeenCalled();
  });

  it("keeps the kindergarten profession visible and saves from the full page", async () => {
    render(
      <MemoryRouter>
        <ProfileSettingsPage
          therapist={new Therapist({
            id: "kindergarten-profile-test",
            name: "גננת בדיקה",
            profession: "גננת",
            phone: "0501234567",
          })}
          onSuccess={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "הגדרות פרופיל מטפל" })).toBeTruthy();
    expect(screen.getAllByText("גננת").length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole("button", { name: "שמור שינויים" }));

    await waitFor(() => expect(invokeApi).toHaveBeenCalledWith(
      "profile",
      expect.objectContaining({ profession: "גננת", phone: "0501234567" }),
    ));
  });
});
