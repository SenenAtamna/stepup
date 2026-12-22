// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Join from "@/pages/Join";
import {
  captureCampaignAttribution,
  getBoundedElapsedSeconds,
} from "@/lib/analytics";
import {
  captureFirstTouchAttribution,
  clearFirstTouchAttribution,
  FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY,
} from "@/lib/utm-attribution";

const {
  invokeApi,
  showError,
  showSuccess,
  trackGoogleAdsLeadConversion,
  trackMetaRegistration,
} = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  trackGoogleAdsLeadConversion: vi.fn(),
  trackMetaRegistration: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));
vi.mock("@/lib/google-ads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/google-ads")>()),
  trackGoogleAdsLeadConversion,
}));
vi.mock("@/lib/meta-pixel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/meta-pixel")>()),
  trackMetaRegistration,
}));

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("ResizeObserver", ResizeObserverMock);

afterEach(() => {
  cleanup();
  delete window.umami;
  window.localStorage.clear();
  window.sessionStorage.clear();
  clearFirstTouchAttribution();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
});

function renderJoin() {
  captureCampaignAttribution("?utm_source=google&utm_campaign=summer-2026");
  captureFirstTouchAttribution(
    "?utm_source=google&utm_medium=cpc&utm_campaign=summer-2026&utm_adset=clinics&utm_content=creative",
    "/join",
  );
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

async function fillValidSignupForm(profession = "קלינאות תקשורת") {
  fireEvent.change(screen.getByLabelText("שם מלא"), {
    target: { value: "Example Person" },
  });
  fireEvent.change(screen.getByLabelText("אימייל לכניסה"), {
    target: { value: "person@example.com" },
  });
  fireEvent.change(screen.getByLabelText("סיסמה"), {
    target: { value: "secure-password" },
  });

  fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: profession }));
}

async function submitSignupAndWaitForConfirmation() {
  await fillValidSignupForm();
  fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));
  await screen.findByRole("heading", { name: "בדקו את תיבת הדואר" });
}

async function submitSignupAndExpireResendCooldown() {
  await fillValidSignupForm();
  vi.useFakeTimers();
  fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(screen.getByRole("heading", { name: "בדקו את תיבת הדואר" })).toBeTruthy();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60_000);
  });
}

describe("signup campaign analytics", () => {
  it("allows self-signup as a kindergarten teacher without implying organization membership", async () => {
    invokeApi.mockResolvedValue({
      data: { emailConfirmationRequired: true },
      error: null,
    });
    renderJoin();
    await fillValidSignupForm("גננת");

    expect(screen.getByTestId("kindergarten-signup-note").textContent).toContain(
      "שיוך לגן או לבית ספר",
    );
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));
    await screen.findByRole("heading", { name: "בדקו את תיבת הדואר" });

    expect(invokeApi).toHaveBeenCalledWith(
      "join-request",
      expect.objectContaining({
        profession: "גננת",
        email: "person@example.com",
      }),
      { allowAnon: true },
    );
  });

  it("tracks form view, valid submission, and success by campaign without form data", async () => {
    invokeApi.mockResolvedValue({
      data: { emailConfirmationRequired: true },
      error: null,
    });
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
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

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
    expect(serializedEvents).not.toContain("secure-password");
  });

  it("sends first-touch attribution to the join request and clears it only after success", async () => {
    invokeApi.mockResolvedValue({
      data: { emailConfirmationRequired: true },
      error: null,
    });
    renderJoin();

    await submitSignupAndWaitForConfirmation();

    expect(invokeApi).toHaveBeenCalledWith(
      "join-request",
      expect.objectContaining({
        signup_attribution: expect.objectContaining({
          utm_source: "google",
          utm_medium: "cpc",
          utm_campaign: "summer-2026",
          utm_adset: "clinics",
          utm_content: "creative",
          landing_path: "/join",
        }),
      }),
      { allowAnon: true },
    );
    expect(
      window.sessionStorage.getItem(FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY),
    ).toBeNull();
  });

  it("keeps attribution after a failed request and keeps consent compact on mobile", async () => {
    invokeApi.mockResolvedValue({
      data: null,
      error: { message: "temporary error" },
    });
    renderJoin();
    await fillValidSignupForm();

    const consentBanner = screen.getByTestId("marketing-consent-banner");
    const joinPage = screen.getByTestId("join-page-root");
    expect(consentBanner.className).toContain("relative");
    expect(consentBanner.className).not.toContain("fixed");
    expect(joinPage.className).toContain("pb-8");
    expect(joinPage.firstElementChild).toBe(consentBanner);
    expect(screen.getByTestId("button-consent-essential-only").className).toContain("h-9");
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));
    await waitFor(() => expect(showError).toHaveBeenCalledWith(
      expect.stringContaining("לא הצלחנו להשלים את ההרשמה"),
    ));

    expect(
      window.sessionStorage.getItem(FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY),
    ).not.toBeNull();
    expect(
      screen.queryByRole("heading", { name: "בדקו את תיבת הדואר" }),
    ).toBeNull();
  });

  it("requests Meta conversion after account creation, before email verification", async () => {
    invokeApi.mockResolvedValue({
      data: { emailConfirmationRequired: true },
      error: null,
    });
    renderJoin();
    await fillValidSignupForm();
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    await screen.findByRole("heading", { name: "בדקו את תיבת הדואר" });
    expect(trackGoogleAdsLeadConversion).toHaveBeenCalledTimes(1);
    expect(trackGoogleAdsLeadConversion).toHaveBeenCalledWith("/join");
    expect(trackMetaRegistration).toHaveBeenCalledTimes(1);
    expect(trackMetaRegistration).toHaveBeenCalledWith("/join");

    invokeApi.mockResolvedValueOnce({
      data: { error: "signup failed" },
      error: null,
    });
    cleanup();
    trackGoogleAdsLeadConversion.mockClear();
    trackMetaRegistration.mockClear();
    renderJoin();
    await fillValidSignupForm();
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));
    await waitFor(() => expect(showError).toHaveBeenCalled());
    expect(trackGoogleAdsLeadConversion).not.toHaveBeenCalled();
    expect(trackMetaRegistration).not.toHaveBeenCalled();
  });

  it("tells the new user verification is the only required step and initially blocks resend", async () => {
    invokeApi.mockResolvedValue({
      data: { emailConfirmationRequired: true },
      error: null,
    });
    renderJoin();
    await submitSignupAndWaitForConfirmation();

    expect(screen.getByText(/אחרי האימות תוכלו להיכנס מיד — אין צורך באישור נוסף/)).toBeTruthy();
    const resendButton = screen.getByTestId("button-resend-confirmation") as HTMLButtonElement;
    expect(resendButton.disabled).toBe(true);
    expect(resendButton.textContent).toContain("60 שניות");
    expect(invokeApi).toHaveBeenCalledTimes(1);
  });

  it("ignores repeat submissions while signup is pending and explains a slow response", async () => {
    let resolveSignup!: (result: { data: { emailConfirmationRequired: boolean }; error: null }) => void;
    invokeApi.mockImplementationOnce(
      () => new Promise((resolve) => { resolveSignup = resolve; }),
    );
    renderJoin();
    await fillValidSignupForm();
    vi.useFakeTimers();

    const form = screen.getByRole("button", { name: "פתיחת חשבון" }).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(invokeApi).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(7000);
    });
    expect(screen.getByTestId("signup-slow-status").textContent).toContain("אין צורך ללחוץ שוב");

    await act(async () => {
      resolveSignup({ data: { emailConfirmationRequired: true }, error: null });
      await Promise.resolve();
    });
    expect(screen.getByRole("heading", { name: "בדקו את תיבת הדואר" })).toBeTruthy();
  });

  it("shows that signup succeeded but verification delivery needs a retry", async () => {
    invokeApi.mockResolvedValue({
      data: {
        emailConfirmationRequired: true,
        emailConfirmationPending: true,
        emailConfirmationSent: false,
      },
      error: null,
    });
    renderJoin();
    await fillValidSignupForm();
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    expect(await screen.findByRole("heading", { name: "בדקו את תיבת הדואר" })).toBeTruthy();
    expect(screen.getByText(/החשבון נוצר, אך לא הצלחנו לאשר את שליחת קישור האימות/)).toBeTruthy();
    expect((screen.getByTestId("button-resend-confirmation") as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows a safe Hebrew recovery message after a server timeout and keeps the form retryable", async () => {
    invokeApi.mockResolvedValue({
      data: null,
      error: { message: "Failed to fetch" },
    });
    renderJoin();
    await fillValidSignupForm();
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    await waitFor(() => expect(showError).toHaveBeenCalledWith(
      expect.stringContaining("אם החשבון כבר נוצר"),
    ));
    expect((screen.getByTestId("button-submit") as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByLabelText("אימייל לכניסה") as HTMLInputElement).value).toBe("person@example.com");
  });

  it("uses a Hebrew retry message when the signup request unexpectedly throws", async () => {
    invokeApi.mockRejectedValue(new Error("provider timeout"));
    renderJoin();
    await fillValidSignupForm();
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    await waitFor(() => expect(showError).toHaveBeenCalledWith(
      expect.stringContaining("לא הצלחנו להשלים את ההרשמה"),
    ));
    expect(showError).not.toHaveBeenCalledWith("provider timeout");
    expect((screen.getByTestId("button-submit") as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows all missing fields, focuses the first, and tracks only safe field names", () => {
    const track = renderJoin();
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    expect(screen.getByText("יש להזין שם מלא")).toBeTruthy();
    expect(screen.getByText("יש להזין כתובת אימייל")).toBeTruthy();
    expect(screen.getByText("יש לבחור מקצוע")).toBeTruthy();
    expect(screen.getByText("יש להזין סיסמה")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("שם מלא"));

    expect(track).toHaveBeenCalledWith(
      "signup_failed",
      expect.objectContaining({
        stage: "validation",
        reason: "multiple_invalid_fields",
        invalid_fields: "full_name,email,profession,password",
        utm_source: "google",
        utm_campaign: "summer-2026",
      }),
    );
    expect(invokeApi).not.toHaveBeenCalled();

    const serializedEvents = JSON.stringify(track.mock.calls);
    expect(serializedEvents).not.toContain("person@example.com");
    expect(serializedEvents).not.toContain("not-an-email");
  });

  it("shows an inline error for an invalid email and records only the field category", () => {
    const track = renderJoin();
    fireEvent.change(screen.getByLabelText("שם מלא"), {
      target: { value: "Example Person" },
    });
    fireEvent.change(screen.getByLabelText("אימייל לכניסה"), {
      target: { value: "not-an-email" },
    });
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: "קלינאות תקשורת" }));
    fireEvent.change(screen.getByLabelText("סיסמה"), {
      target: { value: "secure-password" },
    });

    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    expect(screen.getByText("יש להזין כתובת אימייל תקינה")).toBeTruthy();
    expect(track).toHaveBeenCalledWith(
      "signup_failed",
      expect.objectContaining({
        stage: "validation",
        reason: "invalid_email",
        invalid_fields: "email",
      }),
    );
    expect(invokeApi).not.toHaveBeenCalled();
  });

  it("reports a bounded duration from the form view through a successful signup", async () => {
    invokeApi.mockResolvedValue({
      data: { emailConfirmationRequired: true },
      error: null,
    });
    let now = 10_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const track = renderJoin();

    await fillValidSignupForm();
    now = 16_500;
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    await waitFor(() => {
      expect(track).toHaveBeenCalledWith(
        "signup_completed",
        expect.objectContaining({
          duration_seconds: 6,
          utm_source: "google",
          utm_campaign: "summer-2026",
        }),
      );
    });

    const completedEvent = track.mock.calls.find(([name]) => name === "signup_completed");
    expect(completedEvent?.[1]).toEqual(expect.objectContaining({
      duration_seconds: 6,
      location: "join_form",
      utm_source: "google",
      utm_campaign: "summer-2026",
    }));
    expect(completedEvent?.[1]).not.toHaveProperty("fullName");
    expect(completedEvent?.[1]).not.toHaveProperty("email");
    expect(completedEvent?.[1]).not.toHaveProperty("password");
  });

  it("keeps the original start across failures and starts over on a later visit", async () => {
    let now = 20_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    invokeApi
      .mockResolvedValueOnce({ data: null, error: { message: "temporary error" } })
      .mockResolvedValueOnce({
        data: { emailConfirmationRequired: true },
        error: null,
      });

    const firstVisitTrack = renderJoin();
    await fillValidSignupForm();
    now = 30_000;
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    await waitFor(() => {
      expect(firstVisitTrack).toHaveBeenCalledWith(
        "signup_failed",
        expect.objectContaining({ stage: "request", reason: "api_error" }),
      );
      expect(showError).toHaveBeenCalledWith(
        expect.stringContaining("לא הצלחנו להשלים את ההרשמה"),
      );
    });
    expect(firstVisitTrack.mock.calls.some(([name]) => name === "signup_completed")).toBe(false);
    expect(
      window.sessionStorage.getItem(FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY),
    ).not.toBeNull();
    expect((screen.getByLabelText("שם מלא") as HTMLInputElement).value).toBe("Example Person");
    expect((screen.getByLabelText("אימייל לכניסה") as HTMLInputElement).value).toBe("person@example.com");
    expect((screen.getByLabelText("סיסמה") as HTMLInputElement).value).toBe("secure-password");
    expect(screen.getByRole("combobox").textContent).toContain("קלינאות תקשורת");

    now = 35_000;
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    await waitFor(() => {
      expect(firstVisitTrack).toHaveBeenCalledWith(
        "signup_completed",
        expect.objectContaining({ duration_seconds: 15 }),
      );
    });
    expect(
      window.sessionStorage.getItem(FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY),
    ).toBeNull();
    expect(invokeApi).toHaveBeenCalledTimes(2);
    expect(invokeApi).toHaveBeenLastCalledWith(
      "join-request",
      expect.objectContaining({
        full_name: "Example Person",
        email: "person@example.com",
        profession: "קלינאות תקשורת",
        password: "secure-password",
      }),
      { allowAnon: true },
    );

    cleanup();
    now = 100_000;
    const laterVisitTrack = renderJoin();
    await fillValidSignupForm();
    now = 102_000;
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    await waitFor(() => {
      expect(laterVisitTrack).toHaveBeenCalledWith(
        "signup_completed",
        expect.objectContaining({ duration_seconds: 2 }),
      );
    });
  });

  it("caps signup duration and returns zero if the clock moves backwards", async () => {
    invokeApi.mockResolvedValue({
      data: { emailConfirmationRequired: true },
      error: null,
    });
    let now = 1_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const track = renderJoin();

    await fillValidSignupForm();
    now = 1_000 + 26 * 60 * 60 * 1000;
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    await waitFor(() => {
      expect(track).toHaveBeenCalledWith(
        "signup_completed",
        expect.objectContaining({ duration_seconds: 86_400 }),
      );
    });
    expect(getBoundedElapsedSeconds(2_000, 1_000)).toBe(0);
    expect(getBoundedElapsedSeconds(Number.NaN, 5_000)).toBe(0);
  });

  it("shows a field-level message when profession is missing and clears it after selection", async () => {
    const track = renderJoin();
    fireEvent.change(screen.getByLabelText("שם מלא"), {
      target: { value: "Example Person" },
    });
    fireEvent.change(screen.getByLabelText("אימייל לכניסה"), {
      target: { value: "person@example.com" },
    });
    fireEvent.change(screen.getByLabelText("סיסמה"), {
      target: { value: "secure-password" },
    });

    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    expect(screen.getByText("יש לבחור מקצוע")).toBeTruthy();
    expect(track).toHaveBeenCalledWith(
      "signup_failed",
      expect.objectContaining({
        stage: "validation",
        reason: "missing_profession",
      }),
    );

    fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "קלינאות תקשורת" }));
    expect(screen.queryByText("יש לבחור מקצוע")).toBeNull();
  });

  it("shows a field-level password-length message", () => {
    renderJoin();
    fireEvent.change(screen.getByLabelText("שם מלא"), {
      target: { value: "Example Person" },
    });
    fireEvent.change(screen.getByLabelText("אימייל לכניסה"), {
      target: { value: "person@example.com" },
    });
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: "קלינאות תקשורת" }));
    fireEvent.change(screen.getByLabelText("סיסמה"), {
      target: { value: "short" },
    });
    fireEvent.submit(screen.getByRole("button", { name: "פתיחת חשבון" }).closest("form")!);

    expect(screen.getByText("הסיסמה חייבת להכיל לפחות 8 תווים")).toBeTruthy();
    expect(invokeApi).not.toHaveBeenCalled();
  });

  it("submits optional phone and unchecked service consent separately", async () => {
    invokeApi.mockResolvedValue({
      data: { emailConfirmationRequired: true },
      error: null,
    });
    renderJoin();
    const reassurance = screen.getByText("ללא כרטיס אשראי");
    expect(reassurance.closest(".join-form-card")).toBeTruthy();
    await fillValidSignupForm();
    const phoneInput = screen.getByLabelText(/מספר טלפון/);
    expect(phoneInput).toBeTruthy();
    const consentCheckbox = screen.getByTestId("checkbox-service-updates-consent") as HTMLButtonElement;
    expect(consentCheckbox.getAttribute("aria-checked")).toBe("false");
    const emailConsentCheckbox = screen.getByTestId("checkbox-email-marketing-consent") as HTMLButtonElement;
    expect(emailConsentCheckbox.getAttribute("aria-checked")).toBe("false");
    const passwordInput = screen.getByLabelText("סיסמה");
    const submitButton = screen.getByTestId("button-submit");
    expect(
      passwordInput.compareDocumentPosition(consentCheckbox) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
    expect(
      consentCheckbox.compareDocumentPosition(submitButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
    expect(screen.queryByLabelText(/אימות סיסמה/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "הצגת סיסמה" }));
    expect((screen.getByLabelText("סיסמה") as HTMLInputElement).type).toBe("text");
    fireEvent.click(screen.getByRole("button", { name: "הסתרת סיסמה" }));
    expect((screen.getByLabelText("סיסמה") as HTMLInputElement).type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith(
        "join-request",
        expect.objectContaining({
          full_name: "Example Person",
          email: "person@example.com",
          phone: "",
          service_updates_consent: false,
          email_marketing_consent: false,
          profession: "קלינאות תקשורת",
          password: "secure-password",
        }),
        { allowAnon: true },
      );
      expect(showSuccess).toHaveBeenCalled();
      expect(screen.getByRole("heading", { name: "בדקו את תיבת הדואר" })).toBeTruthy();
      expect(screen.getByText(/person@example\.com/)).toBeTruthy();
    });
  });

  it("sends email marketing consent only after the user explicitly checks it", async () => {
    invokeApi.mockResolvedValue({
      data: { emailConfirmationRequired: true },
      error: null,
    });
    renderJoin();
    await fillValidSignupForm();
    const checkbox = screen.getByTestId("checkbox-email-marketing-consent");
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith(
        "join-request",
        expect.objectContaining({ email_marketing_consent: true }),
        { allowAnon: true },
      );
    });
  });

  it("validates an optional phone before submitting and supports phone-only signup", async () => {
    invokeApi.mockResolvedValue({ data: { emailConfirmationRequired: true }, error: null });
    renderJoin();
    await fillValidSignupForm();
    fireEvent.change(screen.getByLabelText(/מספר טלפון/), { target: { value: "123" } });
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));
    expect(screen.getByTestId("error-phone").textContent).toContain("מספר הטלפון אינו תקין");
    expect(invokeApi).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/מספר טלפון/), { target: { value: "050-1234567" } });
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));
    await waitFor(() => expect(invokeApi).toHaveBeenCalledWith(
      "join-request",
      expect.objectContaining({
        phone: "050-1234567",
        service_updates_consent: false,
      }),
      { allowAnon: true },
    ));
  });

  it("prevents immediate duplicate verification emails, then allows one manual resend", async () => {
    invokeApi.mockResolvedValueOnce({
      data: { emailConfirmationRequired: true },
      error: null,
    });
    let resolveResend!: (result: { data: unknown; error: null }) => void;
    invokeApi.mockImplementationOnce(
      () => new Promise((resolve) => { resolveResend = resolve; }),
    );
    renderJoin();
    await submitSignupAndExpireResendCooldown();

    const button = screen.getByTestId("button-resend-confirmation") as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent.click(screen.getByTestId("button-resend-confirmation"));
    expect(screen.getByText("שולחים...")).toBeTruthy();
    expect(button.disabled).toBe(true);
    expect(invokeApi).toHaveBeenLastCalledWith(
      "resend-confirmation",
      { email: "person@example.com" },
      { allowAnon: true },
    );

    await act(async () => {
      resolveResend({
        data: { success: true, cooldownSeconds: 60 },
        error: null,
      });
    });
    expect(screen.getByTestId("resend-success")).toBeTruthy();
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain("60 שניות");
    expect(screen.getByTestId("resend-success").textContent).not.toContain("person@example.com");
  });

  it("explains a resend failure without exposing account details", async () => {
    invokeApi
      .mockResolvedValueOnce({
        data: { emailConfirmationRequired: true },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: {
          status: 503,
          message: "לא ניתן להשלים את הבקשה כרגע. נסו שוב לאחר שההמתנה תסתיים.",
        },
      });
    renderJoin();
    await submitSignupAndExpireResendCooldown();

    fireEvent.click(screen.getByTestId("button-resend-confirmation"));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const failure = screen.getByTestId("resend-error");
    expect(failure.textContent).toContain("לא ניתן להשלים את הבקשה כרגע");
    expect(failure.textContent).not.toContain("person@example.com");
    expect((screen.getByTestId("button-resend-confirmation") as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows inline login and password-reset links when the email already has an account", async () => {
    invokeApi.mockResolvedValue({
      data: null,
      error: Object.assign(new Error("HTTP 409"), { status: 409 }),
    });
    renderJoin();
    await fillValidSignupForm();
    fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));

    const notice = await screen.findByTestId("signup-existing-account");
    expect(notice.getAttribute("role")).toBe("alert");
    expect(notice.textContent).toContain("כבר יש לכם חשבון?");
    expect(screen.getByRole("link", { name: "התחברו כאן" }).getAttribute("href")).toBe("/auth");
    expect(screen.getByRole("link", { name: "אפסו סיסמה" }).getAttribute("href")).toBe("/auth?mode=reset");
    expect(notice.textContent).not.toContain("person@example.com");
    expect(screen.getByLabelText("אימייל לכניסה").getAttribute("autocomplete")).toBe("username");
  });
});
