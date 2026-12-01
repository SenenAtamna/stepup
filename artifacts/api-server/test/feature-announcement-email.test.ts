import { describe, expect, it } from "vitest";
import {
  buildFeatureAnnouncementDraft,
  buildFeatureAnnouncementEmail,
} from "../src/lib/feature-announcement-email";
import { buildAdminEmailHtml } from "../src/lib/admin-email-template";

describe("feature announcement email", () => {
  it("provides a Hebrew RTL HTML version and matching plain text", () => {
    const email = buildFeatureAnnouncementEmail();

    expect(email.subject).toBe("⏱️ תוך כ-10 דקות ב-STEPUP: מפרופיל ילד לתל״א ותוכנית שנתית");
    expect(email.html).toContain('<html lang="he" dir="rtl">');
    expect(email.html).toContain("width:100%;max-width:560px");
    expect(email.html).toContain("<!--[if mso]>");
    expect(email.html).toContain(
      "display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;",
    );
    const preheaderIndex = email.html.indexOf(email.preheader);
    const logoIndex = email.html.indexOf('alt="לוגו STEPUP"');
    expect(preheaderIndex).toBeGreaterThan(-1);
    expect(preheaderIndex).toBeLessThan(logoIndex);
    expect(email.html).toContain("מהוספת הילד ומילוי הפרופיל ועד תוכנית עבודה שנתית והכנה למפגש — בלי שעות של כתיבה.");
    expect(email.html).toContain("מרגע הוספת הילד ומילוי הפרופיל ב-STEPUP");
    expect(email.html).toContain("<strong style=\"color:#0f766e;font-weight:700;white-space:nowrap;\">כ-10 דקות בזמן אמת</strong>");
    expect(email.html).toContain("מהפרופיל ועד תל״א, תוכנית שנתית והכנה למפגש");
    expect(email.html).toContain("הכול מסודר במקום אחד");
    expect(email.html).toContain("מכל מקום ובכל זמן");
    expect(email.html).toContain("https://stepupapp.co");
    expect(email.html).toContain("מופק ברקע בפחות מדקה");
    expect(email.html.match(/<a href=/g)).toHaveLength(1);

    expect(email.text).toContain("עובדים מסודר. חוסכים זמן. מכל מקום.");
    expect(email.text).toContain("מרגע הוספת הילד ומילוי הפרופיל ב-STEPUP");
    expect(email.text).toContain("כ-10 דקות בזמן אמת");
    expect(email.preheader).toBe(
      "מהוספת הילד ומילוי הפרופיל ועד תוכנית עבודה שנתית והכנה למפגש — בלי שעות של כתיבה.",
    );
    expect(email.text).toContain("https://stepupapp.co");
    expect(email.text).toContain("מהפרופיל ועד תל״א, תוכנית שנתית והכנה למפגש");
    expect(email.text).toContain("הכול מסודר במקום אחד");
    expect(email.text).toContain("מכל מקום ובכל זמן");
    expect(email.text).toContain("מופק ברקע בפחות מדקה");
  });

  it("provides an editable Hebrew campaign draft with the canonical brand spelling", () => {
    const email = buildFeatureAnnouncementEmail();
    const draft = buildFeatureAnnouncementDraft();
    const draftBody = draft.body.replace(/https:\/\/stepupapp\.co/gi, "");
    expect(draft.subject).toBe("⏱️ תוך כ-10 דקות ב-STEPUP: מפרופיל ילד לתל״א ותוכנית שנתית");
    expect(draftBody).toContain("STEPUP");
    expect(draftBody).not.toContain("StepUp");
    const html = buildAdminEmailHtml(email.subject, email.text, {
      unsubscribeUrl: "https://stepupapp.co/email-unsubscribe#token=preview",
    });
    expect(html).toContain("להסרה מרשימת העדכונים");
    expect(html).toContain("https://stepupapp.co/email-unsubscribe#token=preview");
  });
});
