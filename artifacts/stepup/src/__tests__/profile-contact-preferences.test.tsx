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

afterEach(() => cleanup());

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
  });
});
