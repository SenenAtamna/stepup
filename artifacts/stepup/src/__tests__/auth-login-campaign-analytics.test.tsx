// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Auth from "@/pages/Auth";

const { authState } = vi.hoisted(() => ({
  authState: {
    getSession: vi.fn(),
    signInWithPassword: vi.fn(),
    setSession: vi.fn(),
    profileResult: { data: null as any, error: null as any },
  },
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: (...args: unknown[]) => authState.getSession(...args),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
      signInWithPassword: (...args: unknown[]) =>
        authState.signInWithPassword(...args),
      setSession: (...args: unknown[]) => authState.setSession(...args),
      signOut: vi.fn(),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => authState.profileResult,
        }),
      }),
    }),
  },
}));

vi.mock("@/utils/toast", () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

afterEach(() => {
  cleanup();
  delete window.umami;
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/");
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  authState.getSession.mockResolvedValue({ data: { session: null } });
  authState.profileResult = {
    data: { is_admin: true },
    error: null,
  };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ message: "accepted" }),
  }));
});

function renderAuth() {
  window.history.replaceState(
    {},
    "",
    "/auth?utm_source=google&utm_medium=paid-search&utm_campaign=summer-2026&utm_content=hero&utm_term=therapy",
  );
  const track = vi.fn();
  window.umami = { track };

  render(
    <MemoryRouter initialEntries={[window.location.pathname + window.location.search]}>
      <Routes>
        <Route path="/auth" element={<Auth />} />
        <Route path="/dashboard" element={<div>Dashboard</div>} />
      </Routes>
    </MemoryRouter>,
  );

  return track;
}

async function submitLogin() {
  const idInput = await screen.findByLabelText("מספר זהות או אימייל");
  const passwordInput = screen.getByLabelText("סיסמה");
  fireEvent.change(idInput, { target: { value: "therapist@example.com" } });
  fireEvent.change(passwordInput, { target: { value: "private-password" } });
  fireEvent.submit(idInput.closest("form")!);
}

describe("login campaign analytics", () => {
  it("tracks the same safe campaign labels on login start and completion", async () => {
    authState.signInWithPassword.mockResolvedValue({
      data: { user: { id: "therapist-id", user_metadata: {} } },
      error: null,
    });
    const track = renderAuth();

    await submitLogin();

    await waitFor(() => {
      expect(track).toHaveBeenCalledWith(
        "login_completed",
        expect.objectContaining({
          destination: "dashboard",
          utm_source: "google",
          utm_medium: "paid-search",
          utm_campaign: "summer-2026",
          utm_content: "hero",
        }),
      );
    });
    expect(track).toHaveBeenCalledWith(
      "login_started",
      expect.objectContaining({
        location: "auth_form",
        utm_source: "google",
        utm_medium: "paid-search",
        utm_campaign: "summer-2026",
        utm_content: "hero",
      }),
    );

    const serializedEvents = JSON.stringify(track.mock.calls);
    expect(serializedEvents).not.toContain("therapist@example.com");
    expect(serializedEvents).not.toContain("private-password");
    expect(serializedEvents).not.toContain("therapist-id");
    expect(serializedEvents).not.toContain("utm_term");
    expect(serializedEvents).not.toContain("therapy");
  });

  it("tracks the same safe campaign labels on login start and failure", async () => {
    authState.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { message: "Invalid login credentials" },
    });
    const track = renderAuth();

    await submitLogin();

    await waitFor(() => {
      expect(track).toHaveBeenCalledWith(
        "login_failed",
        expect.objectContaining({
          reason: "invalid_or_rejected",
          utm_source: "google",
          utm_medium: "paid-search",
          utm_campaign: "summer-2026",
          utm_content: "hero",
        }),
      );
    });
    expect(track).toHaveBeenCalledWith(
      "login_started",
      expect.objectContaining({
        location: "auth_form",
        utm_source: "google",
        utm_campaign: "summer-2026",
      }),
    );

    const serializedEvents = JSON.stringify(track.mock.calls);
    expect(serializedEvents).not.toContain("therapist@example.com");
    expect(serializedEvents).not.toContain("private-password");
    expect(serializedEvents).not.toContain("utm_term");
    expect(serializedEvents).not.toContain("therapy");
  });

  it("counts an authenticated first sign-in when a password change is required", async () => {
    authState.signInWithPassword.mockResolvedValue({
      data: {
        user: {
          id: "therapist-id",
          user_metadata: { must_change_password: true },
        },
      },
      error: null,
    });
    const track = renderAuth();

    await submitLogin();

    await waitFor(() => {
      expect(track).toHaveBeenCalledWith(
        "login_completed",
        expect.objectContaining({
          destination: "password_change",
          utm_source: "google",
          utm_campaign: "summer-2026",
        }),
      );
    });
  });

  it("rejects a non-email, non-numeric username without calling Supabase", async () => {
    const track = renderAuth();
    const idInput = await screen.findByLabelText("מספר זהות או אימייל");
    fireEvent.change(idInput, { target: { value: "therapist-name" } });
    fireEvent.change(screen.getByLabelText("סיסמה"), { target: { value: "private-password" } });
    fireEvent.submit(idInput.closest("form")!);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "יש להתחבר עם כתובת האימייל שאיתה נרשמתם",
    );
    expect(authState.signInWithPassword).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalledWith("login_started", expect.anything());
  });

  it.each([
    [
      "the error code",
      { code: "email_not_confirmed", message: "Authentication failed" },
    ],
    [
      "the error message",
      { message: "Email not confirmed" },
    ],
  ])("shows an unverified-account message when Supabase identifies it by %s", async (_source, error) => {
    authState.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error,
    });
    const fetchMock = vi.mocked(fetch);
    const track = renderAuth();
    await submitLogin();

    expect((await screen.findByRole("alert")).textContent).toContain("כתובת האימייל עדיין לא אומתה");
    const resendButton = screen.getByRole("button", { name: "שלח שוב מייל אימות" });
    fireEvent.click(resendButton);

    expect((await screen.findByRole("status")).textContent).toContain("נשלח אליו קישור חדש");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/resend-confirmation",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ identifier: "therapist@example.com" }),
      }),
    );
    expect(track).toHaveBeenCalledWith("login_failed", expect.anything());
  });

  it("routes numeric identity login through the server and stores only the verified session", async () => {
    authState.setSession.mockResolvedValue({
      data: { user: { id: "identity-user", user_metadata: {} } },
      error: null,
    });
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockImplementation(async (input) => {
      if (String(input).includes("/api/auth/id-login")) {
        return new Response(JSON.stringify({
          access_token: "verified-access",
          refresh_token: "verified-refresh",
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });
    const track = renderAuth();
    const idInput = await screen.findByLabelText("מספר זהות או אימייל");
    fireEvent.change(idInput, { target: { value: "123456789" } });
    fireEvent.change(screen.getByLabelText("סיסמה"), { target: { value: "private-password" } });
    fireEvent.submit(idInput.closest("form")!);

    await waitFor(() => expect(authState.setSession).toHaveBeenCalledWith({
      access_token: "verified-access",
      refresh_token: "verified-refresh",
    }));
    await waitFor(() => expect(track).toHaveBeenCalledWith("login_completed", expect.anything()));
  });

  it("sends password reset through the API and immediately shows the generic acknowledgement", async () => {
    const fetchMock = vi.mocked(fetch);
    renderAuth();
    const loginPassword = await screen.findByLabelText("סיסמה");
    expect(loginPassword.getAttribute("dir")).toBe("ltr");
    expect(loginPassword.getAttribute("autocapitalize")).toBe("none");
    expect(loginPassword.getAttribute("autocorrect")).toBe("off");
    expect(loginPassword.getAttribute("spellcheck")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "הצגת סיסמה" }));
    expect(loginPassword.getAttribute("type")).toBe("text");
    fireEvent.click(await screen.findByRole("button", { name: "שכחת סיסמה?" }));
    const identifier = screen.getByLabelText("מספר זהות או אימייל");
    fireEvent.change(identifier, { target: { value: "therapist@example.com" } });
    fireEvent.submit(identifier.closest("form")!);

    expect((await screen.findByRole("status")).textContent).toContain("אם הפרטים מתאימים לחשבון");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/password-reset",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ identifier: "therapist@example.com" }),
      }),
    );
    const resetCall = fetchMock.mock.calls.find(([url]) => url === "/api/auth/password-reset");
    expect(resetCall?.[1]?.signal).toBeInstanceOf(AbortSignal);
    const resendButton = screen.getByRole("button", { name: /אפשר לשלוח שוב בעוד 60 שניות/ });
    expect((resendButton as HTMLButtonElement).disabled).toBe(true);
  });
});
