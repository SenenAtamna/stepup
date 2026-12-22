import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildPasswordResetEmail,
  buildSignupNotificationEmail,
  buildWelcomeEmail,
  activatePendingTherapist,
  normalizeLegacyTrialProfiles,
  inviteAndProvisionUser,
  inviteRedirectTo,
  parseInviteUserBody,
  profileFieldsFromInvite,
  permanentFreeAccountFields,
  SUPABASE_INVITE_EMAIL_HTML,
  SUPABASE_INVITE_EMAIL_SUBJECT,
} from "../src/lib/invite-user";
import {
  ALLOWED_PROFESSION_LABELS,
  isAllowedProfession,
  isValidEmail,
  parseJoinRequestBody,
  parseTherapistProfileUpdate,
} from "../src/lib/admin-catalog";

function expectOneStepUpLogo(html: string, src = "https://stepupapp.co/favicon.png") {
  const logos = [...html.matchAll(/<img\b[^>]*>/g)];
  expect(logos).toHaveLength(1);
  expect(logos[0][0]).toContain(`src="${src}"`);
  expect(logos[0][0]).toContain('alt="STEPUP logo"');
}

describe("buildPasswordResetEmail", () => {
  it("includes the recovery link and escapes user-controlled HTML values", () => {
    process.env.APP_PUBLIC_URL = "https://stepup.example.com";
    const email = buildPasswordResetEmail({
      fullName: "נועה <מנהלת>",
      resetLink: "https://stepup.example/reset?token=abc&next=auth",
    });

    expect(email.subject).toContain("איפוס");
    expect(email.text).toContain("https://stepup.example/reset?token=abc&next=auth");
    expect(email.html).toContain("נועה &lt;מנהלת&gt;");
    expect(email.html).toContain("token=abc&amp;next=auth");
    expectOneStepUpLogo(email.html, "https://stepup.example.com/favicon.png");
    expect(email.text).toContain("קיבלנו בקשה לאיפוס הסיסמה");
    expect(email.text).not.toContain("<img");
  });
});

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
      expect(parsed.value.subscription_status).toBe("free");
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

  it("keeps kindergarten teacher out of admin-created therapist accounts", () => {
    expect(parseInviteUserBody({ ...valid, profession: "גננת" }).ok).toBe(false);
    expect(
      parseInviteUserBody(
        { ...valid, profession: "גננת", password: "safe-password-123" },
        { allowPassword: true, requirePassword: true, allowKindergartenTeacher: true },
      ).ok,
    ).toBe(true);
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
  it("allows kindergarten teacher as a self-signup profession", () => {
    const parsed = parseJoinRequestBody({
      full_name: "נועה כהן",
      email: "noa@example.com",
      profession: "גננת",
      password: "safe-password-123",
    });
    expect(parsed).toMatchObject({ ok: true, value: { profession: "גננת" } });
  });

  it("defaults email marketing consent to false and validates an explicit choice", () => {
    const base = {
      full_name: "נועה כהן",
      email: "noa@example.com",
      profession: "גננת",
      password: "safe-password-123",
    };
    expect(parseJoinRequestBody(base)).toMatchObject({
      ok: true,
      value: { email_marketing_consent: false },
    });
    expect(parseJoinRequestBody({ ...base, email_marketing_consent: true })).toMatchObject({
      ok: true,
      value: { email_marketing_consent: true },
    });
    expect(parseJoinRequestBody({ ...base, email_marketing_consent: "yes" })).toMatchObject({
      ok: false,
    });
  });

  it("accepts a therapist join request for a listed profession", () => {
    const parsed = parseJoinRequestBody({
      full_name: "נועה כהן",
      email: "noa@example.com",
      phone: "050-1234567",
      profession: "פיזיותרפיה",
      password: "safe-password-123",
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.phone).toBe("0501234567");
      expect(parsed.value.service_updates_consent).toBe(false);
    }
  });

  it("allows an omitted phone and consent, while validating both independently", () => {
    const omitted = parseJoinRequestBody({
      full_name: "נועה כהן",
      email: "noa@example.com",
      profession: "פיזיותרפיה",
      password: "safe-password-123",
    });
    expect(omitted).toMatchObject({
      ok: true,
      value: { phone: "", service_updates_consent: false },
    });
    expect(
      parseJoinRequestBody({
        full_name: "נועה כהן",
        email: "noa@example.com",
        phone: "123",
        profession: "פיזיותרפיה",
        password: "safe-password-123",
      }).ok,
    ).toBe(false);
    const phoneWithoutConsent = parseJoinRequestBody({
      full_name: "נועה כהן",
      email: "noa@example.com",
      phone: "050 123-4567",
      service_updates_consent: false,
      profession: "פיזיותרפיה",
      password: "safe-password-123",
    });
    expect(phoneWithoutConsent).toMatchObject({
      ok: true,
      value: { phone: "0501234567", service_updates_consent: false },
    });
    const consentWithoutPhone = parseJoinRequestBody({
      full_name: "נועה כהן",
      email: "noa@example.com",
      service_updates_consent: true,
      profession: "פיזיותרפיה",
      password: "safe-password-123",
    });
    expect(consentWithoutPhone).toMatchObject({
      ok: true,
      value: { phone: "", service_updates_consent: true },
    });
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

describe("parseTherapistProfileUpdate", () => {
  const completeProfile = {
    full_name: "נועה כהן",
    id_number: "123456789",
    birth_date: "1990-01-12",
    profession: "פיזיותרפיה",
    license_number: "PT-123",
    institution: "קליניקת דוגמה",
  };

  it("accepts the full set of therapist-owned profile fields", () => {
    expect(parseTherapistProfileUpdate(completeProfile)).toEqual({
      ok: true,
      value: completeProfile,
    });
  });

  it("accepts a profession with all other professional details omitted", () => {
    const parsed = parseTherapistProfileUpdate({
      ...completeProfile,
      id_number: "",
      birth_date: "",
      license_number: "",
      institution: "",
    });
    expect(parsed).toEqual({
      ok: true,
      value: {
        ...completeProfile,
        id_number: "",
        birth_date: "",
        license_number: "",
        institution: "",
      },
    });
  });

  it("accepts the kindergarten profession used by self-signup profile updates", () => {
    expect(parseTherapistProfileUpdate({
      ...completeProfile,
      profession: "גננת",
    })).toMatchObject({
      ok: true,
      value: { ...completeProfile, profession: "גננת" },
    });
  });

  it("rejects client-supplied consent event timestamps", () => {
    expect(parseTherapistProfileUpdate({
      ...completeProfile,
      service_updates_consent: false,
      service_updates_consent_at: "2000-01-01T00:00:00.000Z",
      service_updates_consent_withdrawn_at: "2000-01-01T00:00:00.000Z",
    })).toMatchObject({ ok: false, status: 400 });
  });

  it("requires profession but does not require optional profile details", () => {
    const parsed = parseTherapistProfileUpdate({
      ...completeProfile,
      profession: "",
      id_number: "",
      birth_date: "",
      license_number: "",
      institution: "",
    });
    expect(parsed).toMatchObject({ ok: false, status: 400 });
  });

  it("rejects an impossible birth date", () => {
    const parsed = parseTherapistProfileUpdate({ ...completeProfile, birth_date: "1990-02-30" });
    expect(parsed).toMatchObject({ ok: false, status: 400 });
  });

  it("normalizes and validates a therapist's contact phone and update consent", () => {
    expect(parseTherapistProfileUpdate({
      ...completeProfile,
      phone: "050 123-4567",
      service_updates_consent: true,
    })).toMatchObject({
      ok: true,
      value: {
        phone: "0501234567",
        service_updates_consent: true,
      },
    });
    expect(parseTherapistProfileUpdate({
      ...completeProfile,
      phone: "123",
      service_updates_consent: false,
    })).toMatchObject({ ok: false, status: 400 });
    expect(parseTherapistProfileUpdate({
      ...completeProfile,
      service_updates_consent: "yes",
    })).toMatchObject({ ok: false, status: 400 });
  });

  it("rejects admin-managed business fields rather than accepting them from a therapist", () => {
    const parsed = parseTherapistProfileUpdate({
      ...completeProfile,
      subscription_status: "active",
      payment_status: "paid",
      organization_id: "other-org",
    });
    expect(parsed).toMatchObject({ ok: false, status: 403 });
  });
});

describe("invite email", () => {
  it("keeps the legacy invite email focused on free access and password setup", () => {
    process.env.APP_PUBLIC_URL = "https://app.example.com";
    expect(inviteRedirectTo()).toBe(
      "https://app.example.com/auth?type=invite",
    );
    expect(SUPABASE_INVITE_EMAIL_SUBJECT).toBe("החשבון החינמי שלך ב‑StepUp אושר");
    expect(SUPABASE_INVITE_EMAIL_HTML).toMatch(/[\u0590-\u05FF]/);
    expect(SUPABASE_INVITE_EMAIL_HTML).toContain("{{ .ConfirmationURL }}");
    expect(SUPABASE_INVITE_EMAIL_HTML).toContain("בחירת סיסמה");
    expect(SUPABASE_INVITE_EMAIL_HTML).toContain("https://stepupapp.co/install");
    expect(SUPABASE_INVITE_EMAIL_HTML).toContain("Add to Home Screen");
    expectOneStepUpLogo(SUPABASE_INVITE_EMAIL_HTML);
    expect(SUPABASE_INVITE_EMAIL_HTML).not.toContain("password");
    expect(SUPABASE_INVITE_EMAIL_HTML).not.toContain("סיסמה:");
  });

  it("builds a welcome email with a sign-in link but never includes a password value", () => {
    process.env.APP_PUBLIC_URL = "https://app.example.com";
    const email = buildWelcomeEmail();

    expect(email.text).toContain("/auth");
    expect(email.html).toContain("/auth");
    expectOneStepUpLogo(email.html, "https://app.example.com/favicon.png");
    expect(email.text).toContain("עד 3 מטופלים פעילים");
    expect(email.text).toContain("https://stepupapp.co/install");
    expect(email.html).toContain("View More");
    expect(email.text).not.toContain("סיסמה זמנית");
    expect(email.text).not.toContain("סיסמה:");
    expect(email.html).not.toContain("סיסמה זמנית");
    expect(email.html).not.toContain("סיסמה:");
    expect(email.text).not.toContain("AcceptancePassword123!");
    expect(email.html).not.toContain("AcceptancePassword123!");
  });
});

describe("signup notification email", () => {
  it("includes signup details without ever including the password", () => {
    process.env.APP_PUBLIC_URL = "https://stepup.example.com";
    const mail = buildSignupNotificationEmail({
      full_name: "נועה <כהן>",
      email: "noa@example.com",
      phone: "0501234567",
      profession: "פיזיותרפיה",
      notes: "אשמח להצטרף",
    });

    expect(mail.subject).toContain("נועה <כהן>");
    expect(mail.text).toContain("noa@example.com");
    expect(mail.html).toContain("נועה &lt;כהן&gt;");
    expectOneStepUpLogo(mail.html, "https://stepup.example.com/favicon.png");
    expect(mail.text).not.toContain("password");
    expect(mail.html).not.toContain("password");
    expect(mail.text).not.toContain("סיסמה");
    expect(mail.html).not.toContain("סיסמה");
  });
});

function inviteInput(overrides: Partial<Parameters<typeof profileFieldsFromInvite>[0]> = {}) {
  return {
    email: "new-therapist@example.com",
    full_name: "מטפל בדיקה",
    phone: "0501234567",
    profession: "פיזיותרפיה",
    id_number: "",
    license_number: "",
    institution: "",
    organization_id: null,
    subscription_status: "free",
    subscription_expires_at: null,
    payment_method: null,
    payment_status: "unpaid",
    payment_notes: null,
    is_admin: false,
    ...overrides,
  };
}

function fakeAdmin(options: {
  existingProfiles?: Array<{ id: string }>;
  profileUpdateError?: { message: string } | null;
  profileExtrasUpdateError?: { message: string } | null;
} = {}) {
  const updates: Record<string, unknown>[] = [];
  const deleteUser = vi.fn(async () => ({ error: null }));
  const createUser = vi.fn(async () => ({
    data: { user: { id: "new-user-id" } },
    error: null,
  }));
  const inviteUserByEmail = vi.fn(async () => ({
    data: { user: { id: "new-user-id" } },
    error: null,
  }));
  const updateUserById = vi.fn(async () => ({ error: null }));
  const profiles = options.existingProfiles ?? [];
  const client = {
    from(table: string) {
      if (table !== "profiles") throw new Error(`unexpected table ${table}`);
      return {
        select() {
          return {
            eq: async () => ({ data: profiles, error: null }),
          };
        },
        update(values: Record<string, unknown>) {
          updates.push(values);
          return {
            eq: async () => ({
              error:
                updates.length === 1
                  ? options.profileUpdateError ?? null
                  : options.profileExtrasUpdateError ?? null,
            }),
          };
        },
      };
    },
    auth: {
      admin: {
        deleteUser,
        createUser,
        inviteUserByEmail,
        updateUserById,
      },
    },
  };
  return { client: client as any, updates, deleteUser, createUser, inviteUserByEmail, updateUserById };
}

describe("inviteAndProvisionUser", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("provisions an invited user with a permanent free account and no password payload", async () => {
    const fake = fakeAdmin();
    const result = await inviteAndProvisionUser(fake.client, inviteInput(), {
      callerIsAdmin: false,
    });

    expect(result).toMatchObject({ userId: "new-user-id", emailed: true });
    expect(fake.inviteUserByEmail).toHaveBeenCalledWith(
      "new-therapist@example.com",
      expect.objectContaining({
        data: expect.not.objectContaining({ password: expect.anything() }),
      }),
    );
    expect(fake.updates[0]).toMatchObject({
      subscription_status: "free",
      subscription_expires_at: null,
    });
  });

  it("defines the approval entitlement as permanent free and unpaid", () => {
    expect(permanentFreeAccountFields()).toEqual({
      subscription_status: "free",
      subscription_expires_at: null,
      payment_method: null,
      payment_status: "unpaid",
      payment_notes: null,
    });
  });

  it("requires email confirmation for public password signups", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-27T12:00:00.000Z"));
    const fake = fakeAdmin();

    const result = await inviteAndProvisionUser(
      fake.client,
      inviteInput({ password: "safe-password-123" }),
      { callerIsAdmin: false },
    );

    expect(result).toMatchObject({ userId: "new-user-id" });
    expect(fake.createUser).toHaveBeenCalledWith(
      expect.objectContaining({ email_confirm: false, password: "safe-password-123" }),
    );
    expect(fake.updates[0]).toMatchObject({
      subscription_status: "free",
      subscription_expires_at: null,
    });
  });

  it("stores safe signup attribution in Auth user metadata without profile columns", async () => {
    const fake = fakeAdmin();
    const signupAttribution = {
      utm_source: "Meta",
      utm_campaign: "StepUp-Signups",
      landing_path: "/join",
      captured_at: "2026-12-12T09:00:00.000Z",
    };

    await inviteAndProvisionUser(
      fake.client,
      inviteInput({ password: "safe-password-123" }),
      {
        callerIsAdmin: false,
        sendWelcomeMessage: false,
        signupAttribution,
      },
    );

    expect(fake.createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        user_metadata: expect.objectContaining({
          signup_attribution: signupAttribution,
        }),
      }),
    );
    expect(fake.updates[0]).not.toHaveProperty("signup_attribution");
  });

  it("can skip the premature welcome email for public email-confirmation signups", async () => {
    const fake = fakeAdmin();
    const sendEmail = vi.spyOn(globalThis, "fetch");

    const result = await inviteAndProvisionUser(
      fake.client,
      inviteInput({ password: "safe-password-123" }),
      { callerIsAdmin: false, sendWelcomeMessage: false },
    );

    expect(result).toEqual({ userId: "new-user-id", emailed: false });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("keeps administrator-created password accounts email-confirmed", async () => {
    const fake = fakeAdmin();
    await inviteAndProvisionUser(
      fake.client,
      inviteInput({ password: "safe-password-123" }),
      { callerIsAdmin: true },
    );
    expect(fake.createUser).toHaveBeenCalledWith(
      expect.objectContaining({ email_confirm: true, password: "safe-password-123" }),
    );
  });

  it("keeps automatic password signups free without an expiry", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-27T12:00:00.000Z"));

    const profile = profileFieldsFromInvite(inviteInput(), {
      isAdmin: false,
    });

    expect(profile.subscription_status).toBe("free");
    expect(profile.subscription_expires_at).toBeNull();
  });

  it("forces every non-admin provisioning path to free and unpaid", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-27T12:00:00.000Z"));

    const profile = profileFieldsFromInvite(
      inviteInput({
        subscription_status: "active",
        subscription_expires_at: "2099-01-01T00:00:00.000Z",
        payment_method: "bit",
        payment_status: "paid",
        payment_notes: "paid outside the app",
      }),
      { isAdmin: false },
    );

    expect(profile).toMatchObject({
      subscription_status: "free",
      subscription_expires_at: null,
      payment_method: null,
      payment_status: "unpaid",
      payment_notes: null,
      is_admin: false,
    });
  });

  it("normalizes legacy trial profiles without touching clinical records", async () => {
    const updates: Record<string, unknown>[] = [];
    const client = {
      from(table: string) {
        expect(table).toBe("profiles");
        return {
          update(values: Record<string, unknown>) {
            updates.push(values);
            return {
              eq() {
                return {
                  in(column: string, ids: string[]) {
                    expect(column).toBe("id");
                    expect(ids).toEqual(["legacy-user"]);
                    return {
                      select: async () => ({ data: [{ id: "legacy-user" }], error: null }),
                    };
                  },
                };
              },
            };
          },
        };
      },
    };

    await expect(normalizeLegacyTrialProfiles(client as any, ["legacy-user"])).resolves.toBe(1);
    expect(updates[0]).toMatchObject({
      subscription_status: "free",
      subscription_expires_at: null,
      payment_status: "unpaid",
      payment_notes: null,
    });
  });

  it("does not query or update profiles when the migration scope is empty", async () => {
    const client = {
      from() {
        throw new Error("an empty migration scope must not query profiles");
      },
    };

    await expect(normalizeLegacyTrialProfiles(client as any, [])).resolves.toBe(0);
  });

  it("rejects a duplicate profile before creating an Auth user", async () => {
    const fake = fakeAdmin({ existingProfiles: [{ id: "already-there" }] });
    const result = await inviteAndProvisionUser(fake.client, inviteInput(), {
      callerIsAdmin: false,
    });

    expect(result).toEqual({ error: "משתמש עם אימייל זה כבר קיים", status: 409 });
    expect(fake.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("deletes the Auth user when profile provisioning fails", async () => {
    const fake = fakeAdmin({ profileUpdateError: { message: "profile unavailable" } });
    const result = await inviteAndProvisionUser(fake.client, inviteInput(), {
      callerIsAdmin: false,
    });

    expect(result).toEqual({ error: "שגיאה בעדכון פרופיל המשתמש", status: 500 });
    expect(fake.deleteUser).toHaveBeenCalledWith("new-user-id");
  });

  it("fails closed when payment fields cannot be saved", async () => {
    const fake = fakeAdmin({ profileExtrasUpdateError: { message: "missing payment_status" } });
    const result = await inviteAndProvisionUser(fake.client, inviteInput(), {
      callerIsAdmin: false,
    });

    expect(result).toEqual({ error: "שגיאה בשמירת נתוני התשלום של המשתמש", status: 500 });
    expect(fake.deleteUser).toHaveBeenCalledWith("new-user-id");
  });

  it("forces an approved pending account to remain permanently free and unpaid", async () => {
    const fake = fakeAdmin();
    const result = await activatePendingTherapist(
      fake.client,
      "pending-user-id",
      inviteInput({
        subscription_status: "active",
        subscription_expires_at: "2099-01-01T00:00:00.000Z",
        payment_method: "bit",
        payment_status: "paid",
        payment_notes: "legacy paid value",
      }),
    );

    expect(result).toEqual({ userId: "pending-user-id", emailed: false });
    expect(fake.updates[0]).toMatchObject({
      subscription_status: "free",
      subscription_expires_at: null,
    });
    expect(fake.updates[1]).toMatchObject({
      payment_method: null,
      payment_status: "unpaid",
      payment_notes: null,
    });
    expect(fake.updateUserById).toHaveBeenCalledWith(
      "pending-user-id",
      expect.objectContaining({
        user_metadata: expect.objectContaining({ pending_join_request: false }),
      }),
    );
  });
});
