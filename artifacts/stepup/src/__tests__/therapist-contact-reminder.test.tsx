// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import TherapistContactReminder from "@/components/TherapistContactReminder";
import { Therapist } from "@/lib/models";

const { invokeApi, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("ResizeObserver", ResizeObserverMock);

const therapist = new Therapist({
  id: "therapist-contact-test",
  name: "נועה כהן",
  profession: "פיזיותרפיה",
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("therapist contact reminder", () => {
  it("only targets a signed-in therapist profile without a phone number", () => {
    const { rerender } = render(
      <TherapistContactReminder therapist={therapist} onProfileUpdate={vi.fn()} />,
    );
    expect(screen.queryByTestId("therapist-contact-reminder")).toBeNull();

    rerender(
      <TherapistContactReminder therapist={therapist} userId="different-user" onProfileUpdate={vi.fn()} />,
    );
    expect(screen.queryByTestId("therapist-contact-reminder")).toBeNull();

    rerender(
      <TherapistContactReminder therapist={therapist} userId={therapist.id} onProfileUpdate={vi.fn()} />,
    );
    expect(screen.getByTestId("therapist-contact-reminder")).toBeTruthy();

    rerender(
      <TherapistContactReminder
        therapist={new Therapist({ ...therapist, phone: "0501234567" })}
        userId={therapist.id}
        onProfileUpdate={vi.fn()}
      />,
    );
    expect(screen.queryByTestId("therapist-contact-reminder")).toBeNull();
  });

  it("can be dismissed and remembers that choice for this account", async () => {
    const { unmount } = render(
      <TherapistContactReminder therapist={therapist} userId={therapist.id} onProfileUpdate={vi.fn()} />,
    );
    fireEvent.click(screen.getByTestId("button-dismiss-phone-reminder"));
    expect(screen.queryByTestId("therapist-contact-reminder")).toBeNull();
    unmount();

    render(
      <TherapistContactReminder therapist={therapist} userId={therapist.id} onProfileUpdate={vi.fn()} />,
    );
    await waitFor(() => expect(screen.queryByTestId("therapist-contact-reminder")).toBeNull());
  });

  it("saves a phone without requiring consent and requests a profile refresh", async () => {
    invokeApi.mockResolvedValue({ data: { success: true }, error: null });
    const onProfileUpdate = vi.fn();
    render(
      <TherapistContactReminder therapist={therapist} userId={therapist.id} onProfileUpdate={onProfileUpdate} />,
    );

    fireEvent.click(screen.getByTestId("button-add-phone-from-reminder"));
    expect((screen.getByTestId("checkbox-reminder-service-updates-consent") as HTMLButtonElement).getAttribute("aria-checked")).toBe("false");
    fireEvent.change(screen.getByTestId("input-reminder-phone"), { target: { value: "050-1234567" } });
    fireEvent.click(screen.getByTestId("button-save-reminder-contact"));

    await waitFor(() => expect(invokeApi).toHaveBeenCalledWith(
      "profile",
      expect.objectContaining({
        phone: "050-1234567",
        service_updates_consent: false,
        full_name: therapist.name,
      }),
    ));
    await waitFor(() => expect(onProfileUpdate).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("therapist-contact-reminder")).toBeNull();
    expect(showSuccess).toHaveBeenCalled();
  });

  it("validates the phone and persists an explicitly selected opt-in", async () => {
    invokeApi.mockResolvedValue({ data: { success: true }, error: null });
    render(
      <TherapistContactReminder therapist={therapist} userId={therapist.id} onProfileUpdate={vi.fn()} />,
    );
    fireEvent.click(screen.getByTestId("button-add-phone-from-reminder"));
    fireEvent.click(screen.getByTestId("button-save-reminder-contact"));
    expect(screen.getByRole("alert").textContent).toContain("מספר טלפון תקין");
    expect(invokeApi).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("input-reminder-phone"), { target: { value: "+972 50 123 4567" } });
    fireEvent.click(screen.getByTestId("checkbox-reminder-service-updates-consent"));
    fireEvent.click(screen.getByTestId("button-save-reminder-contact"));
    await waitFor(() => expect(invokeApi).toHaveBeenCalledWith(
      "profile",
      expect.objectContaining({
        phone: "+972 50 123 4567",
        service_updates_consent: true,
      }),
    ));
    expect(showError).not.toHaveBeenCalled();
  });
});
