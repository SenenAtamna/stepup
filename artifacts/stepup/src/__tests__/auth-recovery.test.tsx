// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Auth from "@/pages/Auth";

const { authState } = vi.hoisted(() => ({
  authState: {
    getSession: vi.fn(),
    verifyOtp: vi.fn(),
    updateUser: vi.fn(),
    getUser: vi.fn(),
    profileResult: { data: null as any, error: null as any },
  },
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: (...args: unknown[]) => authState.getSession(...args),
      verifyOtp: (...args: unknown[]) => authState.verifyOtp(...args),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
      updateUser: (...args: unknown[]) => authState.updateUser(...args),
      getUser: (...args: unknown[]) => authState.getUser(...args),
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
  window.history.replaceState({}, "", "/");
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  authState.getSession.mockResolvedValue({
    data: { session: { user: { id: "recovery-user", user_metadata: {} } } },
  });
  authState.verifyOtp.mockResolvedValue({
    data: { session: { user: { id: "recovery-user", user_metadata: {} } } },
    error: null,
  });
  authState.updateUser.mockResolvedValue({ error: null });
  authState.getUser.mockResolvedValue({
    data: { user: { id: "recovery-user", user_metadata: {} } },
  });
  authState.profileResult = { data: { is_admin: true }, error: null };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status: 200 }));
});

describe("password recovery callback", () => {
  it("opens password setup, consumes the session, and removes callback credentials from the URL", async () => {
    window.history.replaceState(
      {},
      "",
      "/auth?type=recovery#access_token=temporary-access&refresh_token=temporary-refresh&type=recovery",
    );

    render(
      <MemoryRouter initialEntries={["/auth?type=recovery"]}>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "הגדרת סיסמה" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "שמור סיסמה והיכנס" })).toBeTruthy();
    expect(window.location.search).toBe("?type=recovery");
    expect(window.location.hash).toBe("");

    fireEvent.change(screen.getByLabelText("סיסמה חדשה"), {
      target: { value: "updated-password" },
    });
    fireEvent.change(screen.getByLabelText("אימות סיסמה"), {
      target: { value: "updated-password" },
    });
    fireEvent.submit(screen.getByLabelText("סיסמה חדשה").closest("form")!);

    await waitFor(() => {
      expect(authState.updateUser).toHaveBeenCalledWith({
        password: "updated-password",
        data: { must_change_password: false },
      });
    });
  });

  it("verifies a branded recovery token from the URL fragment and removes it from browser history", async () => {
    authState.getSession.mockResolvedValue({ data: { session: null } });
    window.history.replaceState({}, "", "/auth?type=recovery#token_hash=one-time-test-hash");

    render(
      <MemoryRouter initialEntries={["/auth?type=recovery#token_hash=one-time-test-hash"]}>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "הגדרת סיסמה" })).toBeTruthy();
    expect(authState.verifyOtp).toHaveBeenCalledWith({
      type: "recovery",
      token_hash: "one-time-test-hash",
    });
    expect(window.location.search).toBe("?type=recovery");
    expect(window.location.hash).toBe("");
  });
});
