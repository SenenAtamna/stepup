import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildAdminEmailHtml } from "../src/lib/admin-email-template";
import { buildOneClickUnsubscribeHeaders } from "../src/lib/email-delivery";
import { buildChildShareEmail, buildReportShareEmail } from "../src/lib/child-sharing";
import {
  buildDocumentDeliveryEmail,
  buildOrganizationDocumentDeliveryEmail,
} from "../src/lib/document-delivery-security";
import {
  buildPasswordResetEmail,
  buildSignupNotificationEmail,
  buildWelcomeEmail,
  SUPABASE_INVITE_EMAIL_HTML,
} from "../src/lib/invite-user";

const originalPublicUrl = process.env.APP_PUBLIC_URL;

beforeAll(() => {
  process.env.APP_PUBLIC_URL = "https://stepup.example.com";
});

afterAll(() => {
  if (originalPublicUrl === undefined) delete process.env.APP_PUBLIC_URL;
  else process.env.APP_PUBLIC_URL = originalPublicUrl;
});

function assertEmailClientSafeMarkup(
  name: string,
  html: string,
  logoOrigin = "https://stepup.example.com",
) {
  const images = [...html.matchAll(/<img\b[^>]*>/gi)];
  expect(images, `${name} should contain exactly one logo`).toHaveLength(1);
  expect(images[0][0]).toContain('alt="STEPUP logo"');
  expect(images[0][0]).toContain('width="64"');
  expect(images[0][0]).toContain('height="64"');
  expect(images[0][0]).toContain(`src="${logoOrigin}/favicon.png"`);

  expect(html, `${name} should declare Hebrew RTL direction`).toMatch(/<html\b[^>]*lang="he"[^>]*dir="rtl"/i);
  expect(html).toContain('role="presentation"');
  expect(html).toContain('<!--[if mso]>');
  expect(html).toContain('width="100%"');

  // A blocked remote image should still leave both useful alt text and a
  // visible text wordmark in the message.
  const withoutImages = html.replace(/<img\b[^>]*>/gi, "");
  expect(withoutImages).toContain("STEPUP");
  expect(images[0][0]).toContain('alt="STEPUP logo"');
}

describe("StepUp email markup for common email clients", () => {
  const templates = [
    ["admin-composed campaign", () => buildAdminEmailHtml("עדכון חשוב", "תוכן הודעת בדיקה"), "https://stepup.example.com"],
    ["legacy account invitation", () => SUPABASE_INVITE_EMAIL_HTML, "https://stepupapp.co"],
    ["welcome email", () => buildWelcomeEmail().html, "https://stepup.example.com"],
    ["password reset", () => buildPasswordResetEmail({
      fullName: "ישראל ישראלי",
      resetLink: "https://stepup.example.com/reset?token=test",
    }).html, "https://stepup.example.com"],
    ["new account notification", () => buildSignupNotificationEmail({
      full_name: "ישראל ישראלי",
      email: "therapist@example.com",
      phone: "0501234567",
      profession: "ריפוי בעיסוק",
    }).html, "https://stepup.example.com"],
    ["document delivery", () => buildDocumentDeliveryEmail("opaque-token").html, "https://stepup.example.com"],
    ["organization document delivery", () => buildOrganizationDocumentDeliveryEmail("opaque-token").html, "https://stepup.example.com"],
    ["child-share invitation", () => buildChildShareEmail("opaque-token").html, "https://stepup.example.com"],
    ["report-share invitation", () => buildReportShareEmail("opaque-token").html, "https://stepup.example.com"],
  ] as const;

  it.each(templates)("keeps %s readable in table-oriented clients and with images blocked", (name, render, logoOrigin) => {
    const html = render();
    assertEmailClientSafeMarkup(name, html, logoOrigin);
    if (name !== "new account notification") {
      expect(html).toContain("<a href=");
    }
  });

  it("uses table-backed action buttons for invitations and account actions", () => {
    const buttonEmails = [
      SUPABASE_INVITE_EMAIL_HTML,
      buildWelcomeEmail().html,
      buildPasswordResetEmail({
        fullName: "ישראל ישראלי",
        resetLink: "https://stepup.example.com/reset",
      }).html,
      buildAdminEmailHtml("עדכון חשוב", "תוכן הודעת בדיקה"),
    ];

    for (const html of buttonEmails) {
      expect(html).toMatch(/<td\b[^>]*bgcolor="#(?:13b8a6|3b82f6)"/i);
      expect(html).toMatch(/<a\b[^>]*style="display:block;/i);
    }
  });

  it("shows the STEPUP service identity and a personal one-click unsubscribe link in marketing mail", () => {
    const html = buildAdminEmailHtml(
      "עדכון חשוב",
      "תוכן הודעת בדיקה",
      {
        unsubscribeUrl: "https://stepup.example.com/email-unsubscribe#token=personal-token",
      },
    );
    expect(html).toContain("STEPUP —");
    expect(html).toContain('href="https://stepup.example.com"');
    expect(html).toContain("אפשר להסיר את ההרשמה בכל עת, ללא צורך בהתחברות");
    expect(html).toContain("להסרה מרשימת העדכונים");
    expect(html).toContain('href="https://stepup.example.com/email-unsubscribe#token=personal-token"');
    expect(html).toContain('min-height:48px');
    expect(html).toContain('border-top:1px solid #d9e2ec');
    expect(html).toContain('text-align:right;direction:rtl;color:#627d98');
    expect(html).toContain("מערכת מקצועית לתכנון, תיעוד ומעקב בעבודה הטיפולית והחינוכית.");
    expect(buildOneClickUnsubscribeHeaders(
      "https://stepup.example.com/api/email-marketing-unsubscribe?token=personal-token",
    )).toEqual({
      "List-Unsubscribe": "<https://stepup.example.com/api/email-marketing-unsubscribe?token=personal-token>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });

  it("keeps Hebrew email list items comfortably spaced on mobile", () => {
    const html = buildAdminEmailHtml(
      "עדכון חשוב",
      "• קישור להורדת מסמך ראשון\n• קישור להורדת מסמך שני",
    );

    expect(html.match(/<li style="margin:0 0 14px;line-height:1\.75;">/g)).toHaveLength(2);
    expect(html).toContain('<ul style="margin:0 0 20px;padding-right:22px;">');
  });

  it("hides long document URLs behind clear Hebrew download links", () => {
    const documentUrl =
      "https://stepupapp.co/api/public/document-examples/individual?profession=occupational_therapist";
    const caseUrl = "https://stepupapp.co/#document-examples";
    const html = buildAdminEmailHtml(
      "מקרה לדוגמה ב-STEPUP",
      `• ריפוי בעיסוק — ${documentUrl}\n• לצפייה: ${caseUrl}`,
    );

    expect(html).toContain(`href="${documentUrl}"`);
    expect(html).toContain(">הורדת קובץ Word</a>");
    expect(html).toContain(`href="${caseUrl}"`);
    expect(html).toContain(">לצפייה במקרה</a>");
    expect(html).not.toContain(`>${documentUrl}</a>`);
  });
});
