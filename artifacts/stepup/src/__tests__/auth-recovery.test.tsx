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
    signInWithPassword: vi.fn(),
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
      signInWithPassword: (...args: unknown[]) => authState.signInWithPassword(...args),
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
  window.sessionStorage.removeItem("stepup:pwa-install-after-verification");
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

function renderAuthAt(url: string) {
  window.history.replaceState({}, "", url);
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/auth" element={<Auth />} />
        <Route path="/dashboard" element={<div>Dashboard</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function telemetryBodies(): Record<string, unknown>[] {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
  return fetchMock.mock.calls
    .filter(([url]) => String(url).endsWith("api/auth/client-event"))
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)) as Record<string, unknown>);
}

describe("query-form auth links", () => {
  it.each([
    ["query", "/auth?type=recovery&token_hash=query-recovery-hash", "query-recovery-hash"],
    ["fragment", "/auth?type=recovery#token_hash=hash-recovery-hash", "hash-recovery-hash"],
  ])("verifies a recovery token from the %s and scrubs it from the address bar", async (_form, url, tokenHash) => {
    authState.getSession.mockResolvedValue({ data: { session: null } });
    renderAuthAt(url);

    expect(await screen.findByRole("heading", { name: "הגדרת סיסמה" })).toBeTruthy();
    expect(authState.verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: tokenHash });
    expect(window.location.search).toBe("?type=recovery");
    expect(window.location.hash).toBe("");
    expect(window.location.href).not.toContain(tokenHash);
    expect((screen.getByLabelText("סיסמה חדשה") as HTMLInputElement).minLength).toBe(8);
  });

  it.each([
    ["query", "/auth?type=recovery&token_hash=used-query-hash", "used-query-hash"],
    ["fragment", "/auth?type=recovery#token_hash=used-fragment-hash", "used-fragment-hash"],
  ])("keeps a consumed recovery link from the %s single-use", async (_form, url, tokenHash) => {
    authState.getSession.mockResolvedValue({
      data: { session: { user: { id: "existing-user", user_metadata: {} } } },
    });
    authState.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: Object.assign(new Error("token already used"), { code: "otp_expired", status: 403 }),
    });
    renderAuthAt(url);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "קישור איפוס הסיסמה כבר נוצל או שפג תוקפו",
    );
    expect(screen.queryByLabelText("סיסמה חדשה")).toBeNull();
    expect(authState.updateUser).not.toHaveBeenCalled();
    expect(window.location.href).not.toContain(tokenHash);
    await waitFor(() => {
      expect(telemetryBodies()).toEqual([
        { flow: "recovery_verify", outcome: "error", error_code: "otp_expired", http_status: 403 },
      ]);
    });
    expect(JSON.stringify(telemetryBodies())).not.toContain(tokenHash);
  });

  it.each([
    ["query", "/auth?type=signup&token_hash=query-signup-hash", "signup", "query-signup-hash"],
    ["fragment", "/auth?type=signup#token_hash=fragment-signup-hash", "signup", "fragment-signup-hash"],
    [
      "magiclink query",
      "/auth?type=signup&otp_type=magiclink&token_hash=query-magiclink-hash",
      "magiclink",
      "query-magiclink-hash",
    ],
  ])("shows the verification loader for a signup %s link, verifies it, and scrubs the URL", async (_form, url, otpType, tokenHash) => {
    authState.getSession.mockResolvedValue({ data: { session: null } });
    let finishVerification: ((result: unknown) => void) | undefined;
    authState.verifyOtp.mockReturnValueOnce(new Promise((resolve) => {
      finishVerification = resolve;
    }));
    renderAuthAt(url);

    expect(screen.getByRole("status").textContent).toContain("מאמתים את כתובת האימייל שלך");
    expect(screen.queryByLabelText("סיסמה")).toBeNull();
    await waitFor(() => {
      expect(authState.verifyOtp).toHaveBeenCalledWith({ type: otpType, token_hash: tokenHash });
    });
    expect(window.location.search).toBe("?type=signup");
    expect(window.location.hash).toBe("");

    finishVerification?.({
      data: { session: { user: { id: "verified-user", user_metadata: {} } } },
      error: null,
    });
    expect(await screen.findByText("Dashboard")).toBeTruthy();
  });
});

describe("post-verification install handoff", () => {
  function emulateIphone() {
    const names = ["userAgent", "platform", "maxTouchPoints"] as const;
    const descriptors = new Map(names.map((name) => [name, Object.getOwnPropertyDescriptor(navigator, name)]));
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
    });
    Object.defineProperty(navigator, "platform", { configurable: true, value: "iPhone" });
    Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: 5 });
    return () => {
      for (const [name, descriptor] of descriptors) {
        if (descriptor) Object.defineProperty(navigator, name, descriptor);
        else Reflect.deleteProperty(navigator, name);
      }
    };
  }

  it("queues the install guide only after signup verification succeeds and sanitizes the callback URL", async () => {
    const restoreNavigator = emulateIphone();
    const handoff = vi.fn();
    window.addEventListener("stepup:pwa-post-verification", handoff);
    authState.getSession.mockResolvedValue({ data: { session: null } });
    authState.verifyOtp.mockResolvedValue({
      data: { session: { user: { id: "verified-mobile-user", user_metadata: {} } } },
      error: null,
    });
    window.history.replaceState({}, "", "/auth?type=signup&token_hash=one-time-mobile-token");

    renderAuthAt("/auth?type=signup&token_hash=one-time-mobile-token");

    expect(await screen.findByText("Dashboard")).toBeTruthy();
    expect(handoff).toHaveBeenCalledOnce();
    expect(JSON.parse(window.sessionStorage.getItem("stepup:pwa-install-after-verification") || "{}"))
      .toEqual({ continueTo: "/dashboard" });
    expect(window.location.href).not.toContain("one-time-mobile-token");

    window.removeEventListener("stepup:pwa-post-verification", handoff);
    restoreNavigator();
  });

  it("does not queue an install guide for a failed mobile email verification", async () => {
    const restoreNavigator = emulateIphone();
    const handoff = vi.fn();
    window.addEventListener("stepup:pwa-post-verification", handoff);
    authState.getSession.mockResolvedValue({ data: { session: null } });
    authState.verifyOtp.mockResolvedValue({
      data: { session: null },
      error: new Error("expired verification link"),
    });

    renderAuthAt("/auth?type=signup&token_hash=expired-mobile-token");

    expect((await screen.findByTestId("signup-verification-error")).textContent).toContain(
      "קישור האימות כבר נוצל או שפג תוקפו",
    );
    expect(handoff).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem("stepup:pwa-install-after-verification")).toBeNull();

    window.removeEventListener("stepup:pwa-post-verification", handoff);
    restoreNavigator();
  });
});

describe("signup verification banner", () => {
  it("redirects to the dashboard when the verified email matches the active session", async () => {
    authState.getSession.mockResolvedValue({
      data: {
        session: {
          user: {
            id: "verified-user",
            email: "verified@example.test",
            user_metadata: {},
          },
        },
      },
    });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("api/auth/verify-signup")) {
        return new Response(
          JSON.stringify({ status: "already_verified", email: "verified@example.test" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(null, { status: 200 });
    }));
    renderAuthAt("/auth?type=signup&verify_token=signed-session-token");

    expect(await screen.findByText("Dashboard")).toBeTruthy();
    expect(screen.queryByTestId("signup-verification-success")).toBeNull();
  });

  it("shows the resend action and reports only a closed code for a rejected signed token", async () => {
    authState.getSession.mockResolvedValue({ data: { session: null } });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("api/auth/verify-signup")) {
        return new Response(JSON.stringify({ code: "token_expired_or_used" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(null, { status: 200 });
    }));
    renderAuthAt("/auth?type=signup&verify_token=expired-signed-token");

    expect((await screen.findByTestId("signup-verification-error")).textContent).toContain(
      "קישור האימות כבר נוצל או שפג תוקפו",
    );
    expect(screen.getByRole("button", { name: "שלח שוב מייל אימות" })).toBeTruthy();
    await waitFor(() => {
      expect(telemetryBodies()).toContainEqual({
        flow: "signup_verify",
        outcome: "error",
        error_code: "token_expired_or_used",
        http_status: 400,
      });
    });
  });

  it.each([
    ["query", "/auth?type=signup&verify_token=signed-query-token", "signed-query-token"],
    ["fragment", "/auth?type=signup#verify_token=signed-fragment-token", "signed-fragment-token"],
  ])("verifies a signed token from the %s, prefills email, and preserves the success banner", async (_form, url, token) => {
    authState.getSession.mockResolvedValue({
      data: { session: { user: { id: "other-user", email: "other@example.test", user_metadata: {} } } },
    });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("api/auth/verify-signup")) {
        return new Response(
          JSON.stringify({ status: "verified", email: "verified@example.test" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(null, { status: 200 });
    }));
    renderAuthAt(url);

    expect(screen.getByRole("status").textContent).toContain("מאמתים את כתובת האימייל שלך");
    expect((await screen.findByTestId("signup-verification-success")).textContent).toContain(
      "כתובת האימייל אומתה בהצלחה! הזינו את הסיסמה שבחרתם כדי להיכנס לחשבון.",
    );
    expect((screen.getByLabelText("מספר זהות או אימייל") as HTMLInputElement).value)
      .toBe("verified@example.test");
    expect((screen.getByLabelText("סיסמה") as HTMLInputElement).value).toBe("");
    expect(window.location.href).not.toContain(token);
    expect(window.location.search).toBe("?type=signup");
    expect(window.location.hash).toBe("");
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("api/auth/verify-signup"),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ token }),
      }),
    );

    fireEvent.change(screen.getByLabelText("סיסמה"), {
      target: { value: "autofilled-password" },
    });
    expect(screen.getByTestId("signup-verification-success").textContent).toContain(
      "כתובת האימייל אומתה בהצלחה",
    );
  });

  async function renderFailedSignupLink() {
    authState.getSession.mockResolvedValue({ data: { session: null } });
    authState.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: new Error("token already used"),
    });
    renderAuthAt("/auth?type=signup&token_hash=expired-signup-hash");
    const banner = await screen.findByTestId("signup-verification-error");
    expect(banner.textContent).toContain("קישור האימות כבר נוצל או שפג תוקפו");
    return banner;
  }

  it("keeps the banner and resend button when the password field changes (autofill)", async () => {
    await renderFailedSignupLink();
    fireEvent.change(screen.getByLabelText("סיסמה"), { target: { value: "autofilled-password" } });
    fireEvent.change(screen.getByLabelText("מספר זהות או אימייל"), {
      target: { value: "person@example.com" },
    });

    expect(screen.getByTestId("signup-verification-error").textContent).toContain(
      "קישור האימות כבר נוצל או שפג תוקפו",
    );
    expect(screen.getByRole("button", { name: "שלח שוב מייל אימות" })).toBeTruthy();
    expect(telemetryBodies()).toEqual([
      { flow: "signup_verify", outcome: "error", error_code: "unknown" },
    ]);
  });

  it("submits autofilled DOM values, clears the banner on login, and reports only a closed error code", async () => {
    await renderFailedSignupLink();
    authState.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: Object.assign(new Error("Invalid login credentials"), {
        code: "invalid_credentials",
        status: 400,
      }),
    });
    const idInput = screen.getByLabelText("מספר זהות או אימייל") as HTMLInputElement;
    const passwordInput = screen.getByLabelText("סיסמה") as HTMLInputElement;
    expect(idInput.name).toBe("username");
    expect(passwordInput.name).toBe("password");
    // Simulate iOS autofill: the DOM is filled without React change events.
    idInput.value = "person@example.com";
    passwordInput.value = "autofilled-password";
    fireEvent.submit(passwordInput.closest("form")!);

    await waitFor(() => {
      expect(authState.signInWithPassword).toHaveBeenCalledWith({
        email: "person@example.com",
        password: "autofilled-password",
      });
    });
    expect(screen.queryByTestId("signup-verification-error")).toBeNull();
    expect((await screen.findByRole("alert")).textContent).toContain("פרטי הכניסה שגויים");
    await waitFor(() => {
      expect(telemetryBodies()).toContainEqual({
        flow: "email_login",
        outcome: "error",
        error_code: "invalid_credentials",
        http_status: 400,
      });
    });
    const serialized = JSON.stringify(telemetryBodies());
    expect(serialized).not.toContain("person@example.com");
    expect(serialized).not.toContain("autofilled-password");
    expect(serialized).not.toContain("expired-signup-hash");
  });
});
