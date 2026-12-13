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
    emitAuthEvent: vi.fn(),
    profileResult: { data: null as any, error: null as any },
  },
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: (...args: unknown[]) => authState.getSession(...args),
      verifyOtp: (...args: unknown[]) => authState.verifyOtp(...args),
      onAuthStateChange: (callback: (event: never, session: never) => void) => {
        authState.emitAuthEvent.mockImplementation((event, session) => {
          callback(event as never, session as never);
        });
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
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
    authState.getSession.mockResolvedValue({
      data: {
        session: {
          access_token: "temporary-access",
          user: { id: "recovery-user", user_metadata: {} },
        },
      },
    });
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

  it("rejects a consumed recovery token even when an INITIAL_SESSION already exists", async () => {
    let finishVerification: ((result: {
      data: { session: null };
      error: Error;
    }) => void) | undefined;
    authState.verifyOtp.mockReturnValueOnce(new Promise((resolve) => {
      finishVerification = resolve;
    }));
    window.history.replaceState({}, "", "/auth?type=recovery#token_hash=already-used-hash");

    render(
      <MemoryRouter initialEntries={["/auth?type=recovery#token_hash=already-used-hash"]}>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );

    authState.emitAuthEvent("INITIAL_SESSION", {
      user: { id: "existing-user", user_metadata: {} },
    });
    finishVerification?.({
      data: { session: null },
      error: new Error("token already used"),
    });

    expect((await screen.findByRole("alert")).textContent).toContain(
      "קישור איפוס הסיסמה כבר נוצל או שפג תוקפו",
    );
    expect(screen.getByRole("button", { name: "בקש קישור איפוס חדש" })).toBeTruthy();
    expect(screen.queryByLabelText("סיסמה חדשה")).toBeNull();
    expect(authState.updateUser).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "בקש קישור איפוס חדש" }));
    expect(await screen.findByLabelText("מספר זהות או אימייל")).toBeTruthy();
  });

  it("verifies signup token hashes and shows an expired notice for a reused token", async () => {
    authState.getSession.mockResolvedValue({ data: { session: null } });
    authState.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: new Error("token already used"),
    });
    window.history.replaceState({}, "", "/auth?type=signup#token_hash=already-used-signup-hash");

    render(
      <MemoryRouter initialEntries={["/auth?type=signup#token_hash=already-used-signup-hash"]}>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect((await screen.findByRole("alert")).textContent).toContain(
      "קישור האימות כבר נוצל או שפג תוקפו",
    );
    expect(authState.verifyOtp).toHaveBeenCalledWith({
      type: "signup",
      token_hash: "already-used-signup-hash",
    });
    expect(screen.getByRole("button", { name: "שלח שוב מייל אימות" })).toBeTruthy();
  });

  it("shows a verification loading card without login fields while signup verification is pending", async () => {
    authState.getSession.mockResolvedValue({ data: { session: null } });
    let finishVerification: ((result: {
      data: { session: null };
      error: Error;
    }) => void) | undefined;
    authState.verifyOtp.mockReturnValueOnce(new Promise((resolve) => {
      finishVerification = resolve;
    }));
    window.history.replaceState({}, "", "/auth?type=signup#token_hash=pending-signup-hash");

    render(
      <MemoryRouter initialEntries={["/auth?type=signup#token_hash=pending-signup-hash"]}>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect((await screen.findByRole("status")).textContent).toContain(
      "מאמתים את כתובת האימייל שלך",
    );
    expect(screen.queryByLabelText("מספר זהות או אימייל")).toBeNull();
    expect(screen.queryByLabelText("סיסמה")).toBeNull();
    expect(authState.verifyOtp).toHaveBeenCalledWith({
      type: "signup",
      token_hash: "pending-signup-hash",
    });

    finishVerification?.({
      data: { session: null },
      error: new Error("token already used"),
    });
    expect((await screen.findByRole("alert")).textContent).toContain(
      "קישור האימות כבר נוצל או שפג תוקפו",
    );
    expect(screen.getByRole("button", { name: "שלח שוב מייל אימות" })).toBeTruthy();
  });

  it("verifies a valid signup token hash and continues to the dashboard", async () => {
    authState.getSession.mockResolvedValue({ data: { session: null } });
    window.history.replaceState({}, "", "/auth?type=signup#token_hash=valid-signup-hash");

    render(
      <MemoryRouter initialEntries={["/auth?type=signup#token_hash=valid-signup-hash"]}>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Dashboard")).toBeTruthy();
    expect(authState.verifyOtp).toHaveBeenCalledWith({
      type: "signup",
      token_hash: "valid-signup-hash",
    });
  });

  it("uses magiclink only when Supabase returned that verification type", async () => {
    authState.getSession.mockResolvedValue({ data: { session: null } });
    window.history.replaceState(
      {},
      "",
      "/auth?type=signup&otp_type=magiclink#token_hash=valid-magiclink-hash",
    );

    render(
      <MemoryRouter
        initialEntries={[
          "/auth?type=signup&otp_type=magiclink#token_hash=valid-magiclink-hash",
        ]}
      >
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Dashboard")).toBeTruthy();
    expect(authState.verifyOtp).toHaveBeenCalledWith({
      type: "magiclink",
      token_hash: "valid-magiclink-hash",
    });
  });

  it("treats a direct magiclink callback as signup verification", async () => {
    authState.getSession.mockResolvedValue({ data: { session: null } });
    window.history.replaceState({}, "", "/auth?type=magiclink#token_hash=direct-magiclink-hash");

    render(
      <MemoryRouter initialEntries={["/auth?type=magiclink#token_hash=direct-magiclink-hash"]}>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Dashboard")).toBeTruthy();
    expect(authState.verifyOtp).toHaveBeenCalledWith({
      type: "magiclink",
      token_hash: "direct-magiclink-hash",
    });
  });
});
