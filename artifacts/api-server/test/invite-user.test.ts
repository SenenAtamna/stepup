import { describe, expect, it } from "vitest";
import { parseInviteUserBody, inviteRedirectTo, SUPABASE_INVITE_EMAIL_HTML, SUPABASE_INVITE_EMAIL_SUBJECT } from "../src/lib/invite-user";
import {
  ALLOWED_PROFESSION_LABELS,
  isAllowedProfession,
  isValidEmail,
  parseJoinRequestBody,
} from "../src/lib/admin-catalog";

describe("parseInviteUserBody", () => {
  const valid = {
    email: "therapist@example.com",
    full_name: "ישראל ישראלי",
    profession: "ריפוי בעיסוק",
  };

  it("accepts a complete invite without a password", () => {
    const parsed = parseInviteUserBody(valid);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.email).toBe("therapist@example.com");
      expect(parsed.value.subscription_status).toBe("trial");
      expect(parsed.value.payment_status).toBe("unpaid");
    }
  });

  it("rejects a client-supplied password so the server generates one instead", () => {
    const parsed = parseInviteUserBody({ ...valid, password: "Secret123" });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.status).toBe(400);
      expect(parsed.error).toMatch(/סיסמה/);
    }
  });

  it("rejects an invalid phone number when one is provided", () => {
    const parsed = parseInviteUserBody({ ...valid, phone: "123" });
    expect(parsed.ok).toBe(false);
  });

  it("requires name and email", () => {
    expect(parseInviteUserBody({ full_name: "א" }).ok).toBe(false);
    expect(parseInviteUserBody({ email: "a@b.com" }).ok).toBe(false);
  });

  it("rejects unknown professions", () => {
    const parsed = parseInviteUserBody({ ...valid, profession: "רופא שיניים" });
    expect(parsed.ok).toBe(false);
  });

  it("accepts all six professional labels", () => {
    for (const profession of ALLOWED_PROFESSION_LABELS) {
      const parsed = parseInviteUserBody({ ...valid, profession });
      expect(parsed.ok).toBe(true);
    }
  });

  it("keeps payment method and notes when valid", () => {
    const parsed = parseInviteUserBody({
      ...valid,
      payment_method: "bit",
      payment_status: "paid",
      payment_notes: "BIT 22/08",
      subscription_status: "active",
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.payment_method).toBe("bit");
      expect(parsed.value.payment_status).toBe("paid");
      expect(parsed.value.subscription_status).toBe("active");
    }
  });
});

describe("parseJoinRequestBody", () => {
  it("accepts a therapist join request for a listed profession", () => {
    const parsed = parseJoinRequestBody({
      full_name: "נועה כהן",
      email: "noa@example.com",
      phone: "050-1234567",
      profession: "פיזיותרפיה",
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.phone).toBe("0501234567");
    }
  });

  it("requires a valid Israeli phone number", () => {
    expect(
      parseJoinRequestBody({
        full_name: "נועה כהן",
        email: "noa@example.com",
        profession: "פיזיותרפיה",
      }).ok,
    ).toBe(false);
    expect(
      parseJoinRequestBody({
        full_name: "נועה כהן",
        email: "noa@example.com",
        phone: "123",
        profession: "פיזיותרפיה",
      }).ok,
    ).toBe(false);
  });

  it("rejects a free-text profession", () => {
    const parsed = parseJoinRequestBody({
      full_name: "נועה כהן",
      email: "noa@example.com",
      phone: "0501234567",
      profession: "אחר",
    });
    expect(parsed.ok).toBe(false);
  });
});

describe("admin catalog", () => {
  it("lists exactly six professions", () => {
    expect(ALLOWED_PROFESSION_LABELS).toHaveLength(6);
    expect(isAllowedProfession("פיזיותרפיה")).toBe(true);
    expect(isAllowedProfession("טיפול רגשי")).toBe(true);
    expect(isValidEmail("bad")).toBe(false);
    expect(isValidEmail("ok@stepupapp.co")).toBe(true);
  });
});

describe("welcome email", () => {
  it("generates a unique readable temporary password", async () => {
    const { generateTemporaryPassword } = await import("../src/lib/welcome-email");
    const first = generateTemporaryPassword();
    const second = generateTemporaryPassword();
    expect(first).toMatch(/^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/);
    expect(first).not.toBe(second);
  });

  it("writes a Welcome to StepUp app message with the generated password", async () => {
    const { buildWelcomeEmail } = await import("../src/lib/welcome-email");
    const email = buildWelcomeEmail({
      fullName: "נועה",
      email: "noa@example.com",
      password: "Abcd-Efgh-2345",
      loginUrl: "https://stepupapp.co/auth",
    });
    expect(email.subject).toBe("Welcome to StepUp app");
    expect(email.text).toContain("Welcome to StepUp app");
    expect(email.text).toContain("Abcd-Efgh-2345");
    expect(email.text).toContain("noa@example.com");
    expect(email.html).toContain("Welcome to StepUp app");
  });

  it("points the invite email at the Replit app set-password screen", () => {
    process.env.APP_PUBLIC_URL = "https://app.example.com";
    expect(inviteRedirectTo()).toBe(
      "https://app.example.com/auth?type=invite",
    );
    expect(SUPABASE_INVITE_EMAIL_SUBJECT).toBe("Welcome to StepUp app");
    expect(SUPABASE_INVITE_EMAIL_HTML).toContain("{{ .ConfirmationURL }}");
    expect(SUPABASE_INVITE_EMAIL_HTML).toContain("Welcome to StepUp app");
    expect(SUPABASE_INVITE_EMAIL_HTML).toMatch(/[\u0590-\u05FF]/);
    expect(SUPABASE_INVITE_EMAIL_HTML).toContain("{{ .Email }}");
  });
});
