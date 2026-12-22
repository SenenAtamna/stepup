import { describe, expect, it } from "vitest";
import {
  buildPwaInstallInviteEmail,
  PWA_INSTALL_INVITE_SUBJECT,
  PWA_INSTALL_URL,
} from "../src/lib/pwa-install-invite-email";

describe("PWA install invite email", () => {
  it("builds the Hebrew RTL HTML and plain-text email with the install guide link", () => {
    const email = buildPwaInstallInviteEmail();

    expect(email.subject).toBe(
      "StepUp על מסך הבית שלך בנייד — גישה מהירה בנגיעה אחת בין טיפולים",
    );
    expect(email.subject).toBe(PWA_INSTALL_INVITE_SUBJECT);
    expect(email.html).toContain('<html lang="he" dir="rtl">');
    expect(email.html).toContain('dir="rtl" lang="he"');
    expect(email.html).toContain("background:#f8fafc");
    expect(email.html).toContain("#0f766e");
    expect(email.html).toContain("#115e59");
    expect(email.html).toContain('href="https://stepupapp.co/install"');
    expect(email.html).toContain("למדריך ההתקנה המצולם (דקה אחת) ←");
    expect(email.html).toContain("כניסה מיידית בין טיפול לטיפול");
    expect(email.html).toContain("מסך מלא ונוח לתיעוד מהיר בנייד");
    expect(email.html).toContain("עבודה רציפה מכל מכשיר");
    expect(email.html).toContain("View More");
    expect(email.html).toContain("התקנת אפליקציה");
    expect(email.html).toContain("צוות StepUp");
    expect(email.text).toContain(`https://stepupapp.co/install`);
    expect(email.text).toContain(PWA_INSTALL_URL);
    expect(email.text).toContain("באייפון: דרך Safari");
    expect(email.text).toContain("באנדרואיד: דרך Chrome");
    expect(email.text).toContain("צוות StepUp");
  });

  it("adds a personal unsubscribe link only when the campaign supplies one", () => {
    const email = buildPwaInstallInviteEmail({
      unsubscribeUrl: "https://stepupapp.co/email-unsubscribe#token=personal-token",
      supportWhatsAppUrl: "https://wa.me/972549397798?text=hello",
    });

    expect(email.html).toContain(
      'href="https://stepupapp.co/email-unsubscribe#token=personal-token"',
    );
    expect(email.html).toContain("קיבלתם את העדכון כי בחרתם לקבל הודעות מ-STEPUP");
    expect(email.html).toContain("דברו איתנו ב-WhatsApp");
    expect(email.text).toContain(
      "להסרה מרשימת העדכונים ללא התחברות: https://stepupapp.co/email-unsubscribe#token=personal-token",
    );
    expect(email.text).toContain("לשאלות או להצעות לשיפור ב-WhatsApp");
  });
});
