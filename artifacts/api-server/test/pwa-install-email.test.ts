import { describe, expect, it } from "vitest";
import { buildAdminEmailHtml } from "../src/lib/admin-email-template";
import { buildEmailDocument } from "../src/lib/email-brand";
import { buildPasswordResetEmail, buildWelcomeEmail } from "../src/lib/invite-user";
import { buildPwaInstallInviteEmail } from "../src/lib/pwa-install-invite-email";
import { buildPostVerificationWelcomeEmail } from "../src/lib/post-verification-welcome-email";
import {
  appendCompactPwaReminderEmailText,
  buildCompactPwaReminderEmailHtml,
  buildCompactPwaReminderEmailText,
  buildPwaInstallGuideEmailHtml,
  hasPwaInstallGuideContent,
} from "../src/lib/pwa-install-guide-email";

describe("compact PWA install reminder email", () => {
  it("adds one compact block to shared and admin templates only when requested", () => {
    const shared = buildEmailDocument("<p>תוכן.</p>", { includePwaReminder: true });
    const admin = buildAdminEmailHtml("עדכון", "תוכן.", {
      includePwaReminder: true,
    });

    expect(shared).toContain("STEPUP_COMPACT_PWA_INSTALL_REMINDER");
    expect(admin).toContain("STEPUP_COMPACT_PWA_INSTALL_REMINDER");
    expect(buildEmailDocument("<p>תוכן.</p>")).not.toContain(
      "STEPUP_COMPACT_PWA_INSTALL_REMINDER",
    );
    expect(buildAdminEmailHtml("עדכון", "תוכן.")).not.toContain(
      "STEPUP_COMPACT_PWA_INSTALL_REMINDER",
    );
  });

  it("does not add a second block to full-guided or already-linked messages", () => {
    const fullGuide = buildEmailDocument(buildPwaInstallGuideEmailHtml(), {
      includePwaReminder: true,
    });
    const linkedContent = buildEmailDocument(
      '<p><a href="https://stepupapp.co/install">מדריך</a></p>',
      { includePwaReminder: true },
    );

    expect(fullGuide).not.toContain("STEPUP_COMPACT_PWA_INSTALL_REMINDER");
    expect(linkedContent).not.toContain("STEPUP_COMPACT_PWA_INSTALL_REMINDER");
    expect(hasPwaInstallGuideContent(buildPwaInstallGuideEmailHtml())).toBe(true);
  });

  it("provides matching Hebrew text and inserts the reminder before a marked footer", () => {
    const text = appendCompactPwaReminderEmailText(
      "תוכן.\n<!-- STEPUP_EMAIL_FOOTER -->\nביטול הרשמה",
      true,
    );

    expect(buildCompactPwaReminderEmailText()).toContain(
      "https://stepupapp.co/install",
    );
    expect(text.indexOf("כדי להקל על העבודה שלכם")).toBeLessThan(
      text.indexOf("ביטול הרשמה"),
    );
    expect(text).not.toContain("STEPUP_EMAIL_FOOTER");
    const reminderHtml = buildCompactPwaReminderEmailHtml();
    expect(reminderHtml).toContain('dir="rtl"');
    expect(reminderHtml).toContain(
      "הוסיפו את StepUp למסך הבית בנייד וכנסו לתיקים ולתיעוד בלחיצה אחת בין מפגשים.",
    );
    expect(reminderHtml).toContain(
      'באייפון (<span dir="ltr">Safari</span>): שיתוף ← הוספה למסך הבית (<span dir="ltr">Add to Home Screen</span>)',
    );
    expect(reminderHtml).toContain(
      'באנדרואיד (<span dir="ltr">Chrome</span>): תפריט (⋮) ← הוספה למסך הבית',
    );
    expect(reminderHtml).not.toContain("Add to Home Screen).</");
    expect(buildCompactPwaReminderEmailText()).toContain(
      "כדי להקל על העבודה שלכם — בלי לחפש את StepUp בכל פעם מחדש",
    );
  });

  it("keeps password-reset, admin-alert, and full PWA campaign templates unchanged", () => {
    const passwordReset = buildPasswordResetEmail({
      fullName: "מטפלת לדוגמה",
      resetLink: "https://stepupapp.co/auth/reset",
    });
    const adminAlert = buildAdminEmailHtml("התראת מערכת", "תוכן תפעולי");
    const pwaCampaign = buildPwaInstallInviteEmail();
    const provisionWelcome = buildWelcomeEmail();
    const verificationWelcome = buildPostVerificationWelcomeEmail();

    expect(passwordReset.html).not.toContain("STEPUP_COMPACT_PWA_INSTALL_REMINDER");
    expect(passwordReset.text).not.toContain("https://stepupapp.co/install");
    expect(adminAlert).not.toContain("STEPUP_COMPACT_PWA_INSTALL_REMINDER");
    expect(pwaCampaign.html).not.toContain("STEPUP_COMPACT_PWA_INSTALL_REMINDER");
    expect(pwaCampaign.html).toContain('href="https://stepupapp.co/install"');
    expect(provisionWelcome.html).toContain("STEPUP_FULL_PWA_INSTALL_GUIDE");
    expect(provisionWelcome.html).not.toContain("STEPUP_COMPACT_PWA_INSTALL_REMINDER");
    expect(verificationWelcome.html).toContain("STEPUP_FULL_PWA_INSTALL_GUIDE");
    expect(verificationWelcome.html).not.toContain("STEPUP_COMPACT_PWA_INSTALL_REMINDER");
  });
});
