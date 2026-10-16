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
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status: 200 }));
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
});
