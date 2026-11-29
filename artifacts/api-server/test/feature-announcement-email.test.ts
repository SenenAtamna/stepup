import { describe, expect, it } from "vitest";
import {
  buildFeatureAnnouncementDraft,
  buildFeatureAnnouncementEmail,
} from "../src/lib/feature-announcement-email";
import { buildAdminEmailHtml } from "../src/lib/admin-email-template";

describe("feature announcement email", () => {
  it("provides a Hebrew RTL HTML version and matching plain text", () => {
    const email = buildFeatureAnnouncementEmail();

    expect(email.subject).toContain("חדש ב-STEPUP");
    expect(email.html).toContain('<html lang="he" dir="rtl">');
    expect(email.html).toContain("width:100%;max-width:560px");
    expect(email.html).toContain("<!--[if mso]>");
    expect(email.html).toContain("תוכנית עבודה שנתית מותאמת אישית");
    expect(email.html).toContain("הכנה ממוקדת לכל מפגש + דף עבודה להדפסה");
    expect(email.html).toContain("עובד ברקע בשבילכם");
    expect(email.html).toContain("להדפסה מיידית ב-PDF");
    expect(email.html).toContain("https://stepupapp.co");
    expect(email.html).toContain("שיקול הדעת הקליני");
    expect(email.html.match(/<a href=/g)).toHaveLength(1);

    expect(email.text).toContain("מהיום ב-STEPUP");
    expect(email.text).toContain("https://stepupapp.co");
    expect(email.text).toContain("תוכנית עבודה שנתית מותאמת אישית");
    expect(email.text).toContain("הכנה ממוקדת לכל מפגש");
    expect(email.text).toContain("עובד ברקע בשבילכם");
    expect(email.text).toContain("שיקול הדעת הקליני");
  });

  it("provides an editable Hebrew campaign draft with the canonical brand spelling", () => {
    const email = buildFeatureAnnouncementEmail();
    const draft = buildFeatureAnnouncementDraft();
    const draftBody = draft.body.replace(/https:\/\/stepupapp\.co/gi, "");
    expect(draft.subject).toContain("STEPUP");
    expect(draftBody).toContain("STEPUP");
    expect(draftBody).not.toContain("StepUp");
    const html = buildAdminEmailHtml(email.subject, email.text, {
      unsubscribeUrl: "https://stepupapp.co/email-unsubscribe#token=preview",
    });
    expect(html).toContain("להסרה מרשימת העדכונים");
    expect(html).toContain("https://stepupapp.co/email-unsubscribe#token=preview");
  });
});
