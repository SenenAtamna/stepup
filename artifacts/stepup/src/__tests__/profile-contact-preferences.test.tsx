// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ProfileSettingsDialog from "@/components/ProfileSettingsDialog";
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
  it("lets a therapist revoke phone-update consent without clearing the phone", async () => {
    const onSuccess = vi.fn();
    render(
      <MemoryRouter>
        <ProfileSettingsDialog therapist={therapist} onSuccess={onSuccess} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "הגדרות פרופיל" }));
    expect(await screen.findByRole("heading", { name: "עדכונים במייל" })).toBeTruthy();
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("h-[100dvh]");
    expect(dialog.className).toContain("sm:max-h-[90dvh]");
    expect(dialog.className).toContain("sm:overflow-hidden");
    expect(screen.getByRole("button", { name: "חזרה וסגירת ההגדרות" })).toBeTruthy();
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

  it("keeps a kindergarten profession visible and submits profile edits in the same dialog", async () => {
    const windowOpen = vi.spyOn(window, "open").mockImplementation(() => null);
    const currentPath = window.location.pathname;
    render(
      <MemoryRouter>
        <ProfileSettingsDialog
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

    fireEvent.click(screen.getByRole("button", { name: "הגדרות פרופיל" }));
    await screen.findByRole("heading", { name: "הגדרות פרופיל מטפל" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("button", { name: "חזרה וסגירת ההגדרות" })).toBeTruthy();
    expect(window.location.pathname).toBe(currentPath);
    expect(windowOpen).not.toHaveBeenCalled();
    expect(screen.getAllByText("גננת").length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole("button", { name: "שמור שינויים" }));

    await waitFor(() => expect(invokeApi).toHaveBeenCalledWith(
      "profile",
      expect.objectContaining({ profession: "גננת", phone: "0501234567" }),
    ));
  });
});
