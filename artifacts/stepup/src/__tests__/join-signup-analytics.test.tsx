// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Join from "@/pages/Join";
import { captureCampaignAttribution } from "@/lib/analytics";

const { invokeApi, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));

afterEach(() => {
  cleanup();
  delete window.umami;
  window.sessionStorage.clear();
});

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
});

function renderJoin() {
  captureCampaignAttribution("?utm_source=google&utm_campaign=summer-2026");
  const track = vi.fn();
  window.umami = { track };
  render(
    <MemoryRouter initialEntries={["/join?utm_source=google&utm_campaign=summer-2026"]}>
      <Routes>
        <Route path="/join" element={<Join />} />
      </Routes>
    </MemoryRouter>,
  );
  return track;
}

async function fillValidSignupForm() {
  fireEvent.change(screen.getByLabelText("שם מלא"), {
    target: { value: "Example Person" },
  });
  fireEvent.change(screen.getByLabelText("אימייל לכניסה"), {
    target: { value: "person@example.com" },
  });
  fireEvent.change(screen.getByLabelText("מספר טלפון (לא חובה)"), {
    target: { value: "050-1234567" },
  });
  fireEvent.change(screen.getByLabelText("סיסמה אישית"), {
    target: { value: "secure-password" },
  });
  fireEvent.change(screen.getByLabelText("אימות סיסמה"), {
    target: { value: "secure-password" },
  });

  fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: "קלינאות תקשורת" }));
}

describe("signup campaign analytics", () => {
  it("tracks form view, valid submission, and success by campaign without form data", async () => {
    invokeApi.mockResolvedValue({ data: {}, error: null });
    const track = renderJoin();

    expect(track).toHaveBeenCalledWith(
      "signup_form_view",
      expect.objectContaining({
        location: "join_form",
        utm_source: "google",
        utm_campaign: "summer-2026",
      }),
    );

    await fillValidSignupForm();
    fireEvent.click(screen.getByRole("button", { name: "הרשמה ופתיחת חשבון" }));

    await waitFor(() => {
      expect(track).toHaveBeenCalledWith(
        "signup_valid_submission",
        expect.objectContaining({
          location: "join_form",
          utm_source: "google",
          utm_campaign: "summer-2026",
        }),
      );
      expect(track).toHaveBeenCalledWith(
        "signup_completed",
        expect.objectContaining({
          location: "join_form",
          utm_source: "google",
          utm_campaign: "summer-2026",
        }),
      );
    });

    const serializedEvents = JSON.stringify(track.mock.calls);
    expect(serializedEvents).not.toContain("Example Person");
    expect(serializedEvents).not.toContain("person@example.com");
    expect(serializedEvents).not.toContain("050-1234567");
    expect(serializedEvents).not.toContain("secure-password");
  });

  it("tracks native form validation failure with campaign attribution only", () => {
    const track = renderJoin();
    fireEvent.invalid(screen.getByLabelText("שם מלא"));

    expect(track).toHaveBeenCalledWith(
      "signup_failed",
      expect.objectContaining({
        stage: "validation",
        reason: "missing_required_field",
        utm_source: "google",
        utm_campaign: "summer-2026",
      }),
    );
  });

  it("submits successfully without an optional phone number", async () => {
    invokeApi.mockResolvedValue({ data: {}, error: null });
    renderJoin();
    fireEvent.change(screen.getByLabelText("שם מלא"), {
      target: { value: "Example Person" },
    });
    fireEvent.change(screen.getByLabelText("אימייל לכניסה"), {
      target: { value: "person@example.com" },
    });
    fireEvent.change(screen.getByLabelText("סיסמה אישית"), {
      target: { value: "secure-password" },
    });
    fireEvent.change(screen.getByLabelText("אימות סיסמה"), {
      target: { value: "secure-password" },
    });
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "קלינאות תקשורת" }));
    fireEvent.click(screen.getByRole("button", { name: "הרשמה ופתיחת חשבון" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith(
        "join-request",
        expect.objectContaining({
          full_name: "Example Person",
          email: "person@example.com",
          phone: "",
          profession: "קלינאות תקשורת",
          password: "secure-password",
        }),
        { allowAnon: true },
      );
      expect(showSuccess).toHaveBeenCalled();
    });
  });
});
