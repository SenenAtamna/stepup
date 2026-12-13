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
    generateLink.mockImplementation(async () => {
      operations.push("generateLink");
      return {
        data: { properties: { action_link: actionLink } },
        error: null,
      };
    });
    const updateUserById = vi.fn(async (): Promise<{ error: unknown }> => {
      operations.push("updateUserById");
      return { error: null };
    });
    const admin = {
      auth: { admin: { generateLink, updateUserById } },
    } as unknown as SupabaseClient;
    return { admin, generateLink, updateUserById, operations };
  }

  it("generates a magic link for the app callback and sends one welcome-verification email", async () => {
    const { admin, generateLink } = fakeAdmin();
    emailMocks.sendEmailViaProvider.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "resend-message-id" }), { status: 202 }),
    );

    const result = await sendSignupVerificationEmail(admin, email, "join-request-id");

    expect(generateLink).toHaveBeenCalledWith({
      type: "magiclink",
      email,
      options: { redirectTo: `${appUrl}/auth?type=signup` },
    });
    expect(emailMocks.sendEmailViaProvider).toHaveBeenCalledTimes(1);
    expect(emailMocks.sendEmailViaProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        headers: { "Idempotency-Key": "signup-verification/join-request-id" },
        body: expect.objectContaining({
          from: mailFrom,
          to: [email],
          subject: "ברוכים הבאים ל‑StepUp — אימות כתובת האימייל שלך",
          text: expect.stringContaining(actionLink),
          html: expect.stringContaining(actionLink.replaceAll("&", "&amp;")),
        }),
      }),
      { timeoutMs: 8_000 },
    );
    expect(result).toEqual({ sent: true, provider: "resend" });
  });

  it("sends the app-owned signup callback with an encoded token hash", async () => {
    const { admin, generateLink } = fakeAdmin();
    generateLink.mockResolvedValueOnce({
      data: {
        properties: {
          hashed_token: "hash+/=",
          action_link: actionLink,
        },
      },
      error: null,
    });
    emailMocks.sendEmailViaProvider.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "resend-message-id" }), { status: 202 }),
    );

    const result = await sendSignupVerificationEmail(admin, email, "join-request-id");

    expect(emailMocks.sendEmailViaProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          text: expect.stringContaining(
            `${appUrl}/auth?type=signup&token_hash=hash%2B%2F%3D`,
          ),
        }),
      }),
      { timeoutMs: 8_000 },
    );
    expect(result).toEqual({ sent: true, provider: "resend" });
  });

  it("keeps the signup OTP type when Supabase omits verification_type", async () => {
    const { admin, generateLink } = fakeAdmin();
    generateLink.mockResolvedValueOnce({
      data: {
        properties: {
          hashed_token: "signup-hash",
          action_link: actionLink,
        },
      },
      error: null,
    });
    emailMocks.sendEmailViaProvider.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "resend-message-id" }), { status: 202 }),
    );

    await sendSignupVerificationEmail(admin, email, "join-request-id");

    expect(emailMocks.sendEmailViaProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          text: expect.stringContaining(
            `${appUrl}/auth?type=signup&token_hash=signup-hash`,
          ),
        }),
      }),
      { timeoutMs: 8_000 },
    );
  });

  it("preserves a magiclink verification_type in the app callback", async () => {
    const { admin, generateLink } = fakeAdmin();
    generateLink.mockResolvedValueOnce({
      data: {
        properties: {
          hashed_token: "magiclink-hash",
          verification_type: "magiclink",
          action_link: actionLink,
        },
      },
      error: null,
    });
    emailMocks.sendEmailViaProvider.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "resend-message-id" }), { status: 202 }),
    );

    await sendSignupVerificationEmail(admin, email, "join-request-id");

    expect(emailMocks.sendEmailViaProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          text: expect.stringContaining(
            `${appUrl}/auth?type=signup&otp_type=magiclink&token_hash=magiclink-hash`,
          ),
        }),
      }),
      { timeoutMs: 8_000 },
    );
  });

  it("restores the new signup password after generateLink and before delivery", async () => {
    const { admin, updateUserById, operations } = fakeAdmin();
    emailMocks.sendEmailViaProvider.mockImplementationOnce(async () => {
      operations.push("sendEmail");
      return new Response(JSON.stringify({ id: "resend-message-id" }), { status: 202 });
    });

    const result = await sendSignupVerificationEmail(
      admin,
      email,
      "join-request-id",
      { userId: "new-user-id", password: "chosen-password-123" },
    );

    expect(result).toEqual({ sent: true, provider: "resend" });
    expect(updateUserById).toHaveBeenCalledWith("new-user-id", {
      password: "chosen-password-123",
    });
    expect(operations).toEqual(["generateLink", "updateUserById", "sendEmail"]);
  });

  it("does not send the verification email if restoring the password fails", async () => {
    const { admin, updateUserById } = fakeAdmin();
    updateUserById.mockResolvedValueOnce({
      error: new Error("provider error containing private values"),
    });

    const result = await sendSignupVerificationEmail(
      admin,
      email,
      "join-request-id",
      { userId: "new-user-id", password: "chosen-password-123" },
    );

    expect(result).toEqual({
      sent: false,
      provider: "supabase_auth",
      errorCode: "signup_password_restore_failed",
    });
    expect(emailMocks.sendEmailViaProvider).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain(email);
    expect(JSON.stringify(result)).not.toContain("chosen-password-123");
    expect(JSON.stringify(result)).not.toContain("private values");
  });

  it("returns only safe provider metadata when Supabase cannot generate a link", async () => {
    const { admin, generateLink } = fakeAdmin();
    generateLink.mockResolvedValueOnce({
      data: null,
      error: Object.assign(new Error(`failed for ${email} with secret token`), {
        code: "over_request_rate_limit",
        status: 429,
      }),
    });

    const result = await sendSignupVerificationEmail(admin, email, "join-request-id");

    expect(result).toEqual({
      sent: false,
      provider: "supabase_auth",
      errorCode: "over_request_rate_limit",
      statusCode: 429,
    });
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
