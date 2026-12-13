import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const emailMocks = vi.hoisted(() => ({
  sendEmailViaProvider: vi.fn(),
}));

vi.mock("../src/lib/email-delivery", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/email-delivery")>(
    "../src/lib/email-delivery",
  );
  return {
    ...actual,
    sendEmailViaProvider: emailMocks.sendEmailViaProvider,
  };
});

import { sendSignupVerificationEmail } from "../src/lib/invite-user";
import { verifySignupVerificationToken } from "../src/lib/signup-verification-token";

describe("sendSignupVerificationEmail", () => {
  const actionLink =
    "https://auth.stepup.example/verify?token=single-use-token&redirect_to=https%3A%2F%2Fstepup.example%2Fauth";
  const email = "therapist@example.test";
  const mailFrom = "StepUp <noreply@stepup.example>";
  const appUrl = "https://stepup.example";
  let previousMailFrom: string | undefined;
  let previousAppPublicUrl: string | undefined;
  let previousEmailDisabled: string | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    emailMocks.sendEmailViaProvider.mockReset();
    previousMailFrom = process.env.MAIL_FROM;
    previousAppPublicUrl = process.env.APP_PUBLIC_URL;
    previousEmailDisabled = process.env.EMAIL_DELIVERY_DISABLED;
    process.env.MAIL_FROM = mailFrom;
    process.env.APP_PUBLIC_URL = appUrl;
    delete process.env.EMAIL_DELIVERY_DISABLED;
  });

  afterEach(() => {
    if (previousMailFrom === undefined) delete process.env.MAIL_FROM;
    else process.env.MAIL_FROM = previousMailFrom;
    if (previousAppPublicUrl === undefined) delete process.env.APP_PUBLIC_URL;
    else process.env.APP_PUBLIC_URL = previousAppPublicUrl;
    if (previousEmailDisabled === undefined) delete process.env.EMAIL_DELIVERY_DISABLED;
    else process.env.EMAIL_DELIVERY_DISABLED = previousEmailDisabled;
  });

  function fakeAdmin() {
    const operations: string[] = [];
    const generateLink = vi.fn().mockResolvedValue({
      data: { properties: { action_link: actionLink } },
      error: null,
    });
    const getUserById = vi.fn(async (userId: string) => ({
      data: {
        user: {
          id: userId,
          email,
          email_confirmed_at: null,
          app_metadata: { retained: "metadata" },
        },
      },
      error: null,
    }));
    const updateUserById = vi.fn(async (): Promise<{ error: unknown }> => {
      operations.push("updateUserById");
      return { error: null };
    });
    const admin = {
      auth: { admin: { generateLink, getUserById, updateUserById } },
      from(table: string) {
        if (table !== "profiles") throw new Error("unexpected table");
        return {
          select() {
            return {
              eq(_column: string, value: string) {
                return {
                  async limit() {
                    return {
                      data: value === email ? [{ id: "new-user-id" }] : [],
                      error: null,
                    };
                  },
                };
              },
            };
          },
        };
      },
    };
    return { admin: admin as unknown as SupabaseClient, generateLink, getUserById, updateUserById, operations };
  }

  it("sends one signed verification link and updates only app metadata", async () => {
    const { admin, generateLink, updateUserById, operations } = fakeAdmin();
    emailMocks.sendEmailViaProvider.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "resend-message-id" }), { status: 202 }),
    );

    const result = await sendSignupVerificationEmail(admin, email, "join-request-id");

    expect(generateLink).not.toHaveBeenCalled();
    expect(updateUserById).toHaveBeenCalledTimes(1);
    const updatedMetadata = updateUserById.mock.calls[0]?.[1].app_metadata;
    expect(updateUserById).toHaveBeenCalledWith(
      "new-user-id",
      expect.objectContaining({
        app_metadata: expect.objectContaining({
          retained: "metadata",
        }),
      }),
    );
    expect(typeof updatedMetadata?.signup_verify_nonce).toBe("string");
    expect(typeof updatedMetadata?.signup_verify_exp).toBe("number");
    expect(updateUserById.mock.calls[0]?.[1]).not.toHaveProperty("password");
    expect(emailMocks.sendEmailViaProvider).toHaveBeenCalledTimes(1);
    expect(operations).toEqual(["updateUserById"]);
    expect(emailMocks.sendEmailViaProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        headers: { "Idempotency-Key": "signup-verification/join-request-id" },
        body: expect.objectContaining({
          from: mailFrom,
          to: [email],
          subject: "ברוכים הבאים ל‑StepUp — אימות כתובת האימייל שלך",
          text: expect.stringContaining(`${appUrl}/auth?type=signup&verify_token=`),
          html: expect.stringContaining(`${appUrl}/auth?type=signup&amp;verify_token=`),
        }),
      }),
      { timeoutMs: 8_000 },
    );
    expect(result).toEqual({ sent: true, provider: "resend" });
  });

  it("embeds an app-signed 24-hour token with the user id and nonce", async () => {
    const { admin, generateLink, updateUserById } = fakeAdmin();
    emailMocks.sendEmailViaProvider.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "resend-message-id" }), { status: 202 }),
    );

    await sendSignupVerificationEmail(admin, email, "join-request-id", "new-user-id");

    expect(generateLink).not.toHaveBeenCalled();
    const body = emailMocks.sendEmailViaProvider.mock.calls[0]?.[0]?.body;
    const text = typeof body?.text === "string" ? body.text : "";
    const link = text.match(/https:\/\/stepup\.example\/auth\?[^\s]+/u)?.[0];
    expect(link).toBeDefined();
    const parsedLink = new URL(link!);
    expect(parsedLink.searchParams.get("type")).toBe("signup");
    const token = parsedLink.searchParams.get("verify_token");
    expect(token).toBeTruthy();
    expect(parsedLink.searchParams.has("token_hash")).toBe(false);
    const payload = verifySignupVerificationToken(token!);
    expect(payload).toMatchObject({
      uid: "new-user-id",
      n: updateUserById.mock.calls[0]?.[1].app_metadata.signup_verify_nonce,
      exp: updateUserById.mock.calls[0]?.[1].app_metadata.signup_verify_exp,
    });
    expect(payload?.exp).toBeGreaterThan(Date.now());
    expect(emailMocks.sendEmailViaProvider).toHaveBeenCalledWith(
      expect.anything(),
      { timeoutMs: 8_000 },
    );
  });

  it("uses the supplied user id without a profile lookup", async () => {
    const { admin, getUserById, generateLink } = fakeAdmin();
    emailMocks.sendEmailViaProvider.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "resend-message-id" }), { status: 202 }),
    );

    await sendSignupVerificationEmail(admin, email, "join-request-id", "created-user-id");

    expect(getUserById).toHaveBeenCalledWith("created-user-id");
    expect(generateLink).not.toHaveBeenCalled();
  });

  it("fails safely if saving the single-use nonce fails and never sends email", async () => {
    const { admin, updateUserById, generateLink } = fakeAdmin();
    updateUserById.mockResolvedValueOnce({ error: new Error("private provider response") });
    emailMocks.sendEmailViaProvider.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "resend-message-id" }), { status: 202 }),
    );

    const result = await sendSignupVerificationEmail(admin, email, "join-request-id");

    expect(result).toEqual({
      sent: false,
      provider: "supabase_auth",
      errorCode: "signup_verification_token_persist_failed",
    });
    expect(generateLink).not.toHaveBeenCalled();
    expect(emailMocks.sendEmailViaProvider).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain(email);
    expect(JSON.stringify(result)).not.toContain("private provider response");
  });

  it("returns only safe metadata when the user lookup fails", async () => {
    const { admin, getUserById, generateLink } = fakeAdmin();
    getUserById.mockResolvedValueOnce({
      data: { user: null },
      error: new Error(`failed for ${email} with secret token`),
    });

    const result = await sendSignupVerificationEmail(admin, email, "join-request-id");

    expect(result).toEqual({
      sent: false,
      provider: "supabase_auth",
      errorCode: "signup_user_lookup_failed",
    });
    expect(generateLink).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain(email);
    expect(JSON.stringify(result)).not.toContain("secret token");
    expect(emailMocks.sendEmailViaProvider).not.toHaveBeenCalled();
  });

  it("returns the Resend status and safe error code without its message", async () => {
    const { admin } = fakeAdmin();
    emailMocks.sendEmailViaProvider.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          name: "rate_limit_exceeded",
          message: `request failed for ${email} and one-time-token`,
        }),
        { status: 429 },
      ),
    );

    const result = await sendSignupVerificationEmail(admin, email, "join-request-id");

    expect(result).toEqual({
      sent: false,
      provider: "resend",
      statusCode: 429,
      errorCode: "rate_limit_exceeded",
    });
    expect(JSON.stringify(result)).not.toContain(email);
    expect(JSON.stringify(result)).not.toContain("one-time-token");
  });

  it("converts connector exceptions into safe failure metadata", async () => {
    const { admin } = fakeAdmin();
    emailMocks.sendEmailViaProvider.mockRejectedValueOnce(
      Object.assign(new Error(`failure for ${email}`), { code: "ECONNRESET" }),
    );

    const result = await sendSignupVerificationEmail(admin, email, "join-request-id");

    expect(result).toEqual({
      sent: false,
      provider: "resend",
      errorCode: "ECONNRESET",
    });
    expect(JSON.stringify(result)).not.toContain(email);
  });
});
