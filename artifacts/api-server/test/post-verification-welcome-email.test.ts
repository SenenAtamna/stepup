import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  isEmailDeliveryDisabled: vi.fn(() => false),
  sendEmailViaProvider: vi.fn(),
}));

vi.mock("../src/lib/email-delivery", () => ({
  isEmailDeliveryDisabled: mocks.isEmailDeliveryDisabled,
  sendEmailViaProvider: mocks.sendEmailViaProvider,
}));

import {
  buildPostVerificationWelcomeEmail,
  POST_VERIFICATION_WELCOME_SUBJECT,
  sendPostVerificationWelcomeEmail,
} from "../src/lib/post-verification-welcome-email";

describe("post-verification welcome email", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_PUBLIC_URL = "https://stepupapp.co";
    process.env.MAIL_FROM = "StepUp <noreply@example.test>";
    mocks.isEmailDeliveryDisabled.mockReturnValue(false);
    mocks.sendEmailViaProvider.mockResolvedValue({ ok: true, status: 200 });
  });

  it("builds an RTL welcome email with login and PWA installation instructions", () => {
    const email = buildPostVerificationWelcomeEmail();

    expect(email.subject).toBe(POST_VERIFICATION_WELCOME_SUBJECT);
    expect(email.html).toContain('<html lang="he" dir="rtl">');
    expect(email.html).toContain('href="https://stepupapp.co"');
    expect(email.html).toContain('href="https://stepupapp.co/install"');
    expect(email.html).toContain("View More");
    expect(email.html).toContain("Add to Home Screen");
    expect(email.html).toContain("Chrome");
    expect(email.text).toContain("פתוח תיק ראשון");
    expect(email.text).toContain("Safari");
    expect(email.text).toContain("התקנת אפליקציה");
    expect(email.text).not.toContain("הסרה מרשימת");
  });

  it("uses a stable per-user provider idempotency key", async () => {
    await sendPostVerificationWelcomeEmail("new-user@example.test", "user-id-123");

    expect(mocks.sendEmailViaProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        headers: { "Idempotency-Key": "signup-welcome/user-id-123" },
        body: expect.objectContaining({
          to: ["new-user@example.test"],
          subject: POST_VERIFICATION_WELCOME_SUBJECT,
        }),
      }),
    );
  });

  it("does not send when email delivery is disabled", async () => {
    mocks.isEmailDeliveryDisabled.mockReturnValue(true);

    await sendPostVerificationWelcomeEmail("new-user@example.test", "user-id-123");

    expect(mocks.sendEmailViaProvider).not.toHaveBeenCalled();
  });
});
