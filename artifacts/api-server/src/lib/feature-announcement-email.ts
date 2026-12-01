const APP_URL = "https://stepupapp.co";
const REALTIME_DURATION = "כ-10 דקות בזמן אמת";

const announcement = {
  subject: "⏱️ תוך כ-10 דקות ב-STEPUP: מפרופיל ילד לתל״א ותוכנית שנתית",
  preheader: "מהוספת הילד ומילוי הפרופיל ועד תוכנית עבודה שנתית והכנה למפגש — בלי שעות של כתיבה.",
  headline: "עובדים מסודר. חוסכים זמן. מכל מקום.",
  intro: `מרגע הוספת הילד ומילוי הפרופיל ב-STEPUP ועד לתל״א ותוכנית עבודה שנתית מותאמת אישית מלאה — ${REALTIME_DURATION}, במקום שעות של כתיבה ותכנון.`,
  highlights: [
    {
      title: "⏱️ מהפרופיל ועד תל״א, תוכנית שנתית והכנה למפגש",
      description: "מופק ברקע בפחות מדקה, כולל דף עבודה מוכן, בלי להתחיל מאפס.",
    },
    {
      title: "📁 הכול מסודר במקום אחד",
      description: "תיקים, פרופילים, מטרות ותיעוד נגישים ומאורגנים.",
    },
    {
      title: "📱 מכל מקום ובכל זמן",
      description: "ממשיכים מהמחשב או מהנייד, כשנוח לכם.",
    },
  ],
  ctaText: "לכניסה ל-STEPUP",
  footer: "עבודה נעימה ומסודרת, צוות STEPUP",
} as const;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildFeatureAnnouncementEmail() {
  const highlightedIntro = escapeHtml(announcement.intro).replace(
    REALTIME_DURATION,
    `<strong style="color:#0f766e;font-weight:700;white-space:nowrap;">${REALTIME_DURATION}</strong>`,
  );
  const text = [
    announcement.headline,
    "",
    announcement.intro,
    "",
    ...announcement.highlights.flatMap((highlight) => [
      highlight.title,
      highlight.description,
      "",
    ]),
    `${announcement.ctaText}: ${APP_URL}`,
    "",
    announcement.footer,
  ].join("\n");

  const cards = announcement.highlights.map((highlight) => `
    <tr>
      <td style="padding:0 0 12px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border:1px solid #dce7ed;border-right:4px solid #0f766e;border-radius:12px;background:#f8fafc;">
          <tr>
            <td dir="rtl" lang="he" style="padding:16px;text-align:right;font-family:Arial,'Noto Sans Hebrew',sans-serif;color:#172033;">
              <p style="margin:0 0 6px;font-size:17px;font-weight:bold;line-height:1.5;">${escapeHtml(highlight.title)}</p>
              <p style="margin:0;font-size:14px;line-height:1.8;color:#475569;">${escapeHtml(highlight.description)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  `).join("");

  const html = `<!doctype html>
<html lang="he" dir="rtl">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="color-scheme" content="light">
    <title>${escapeHtml(announcement.subject)}</title>
  </head>
  <body dir="rtl" style="margin:0;background:#eef4f7;font-family:Arial,'Noto Sans Hebrew',sans-serif;color:#172033;">
    <div aria-hidden="true" style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${escapeHtml(announcement.preheader)}&#847;&nbsp;&#847;&nbsp;&#847;&nbsp;&#847;&nbsp;&#847;&nbsp;&#847;&nbsp;&#847;&nbsp;&#847;&nbsp;&#847;&nbsp;</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#eef4f7;">
      <tr>
        <td align="center" style="padding:24px 12px;">
          <!--[if mso]>
          <table role="presentation" width="560" align="center" cellspacing="0" cellpadding="0" border="0"><tr><td>
          <![endif]-->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;">
            <tr>
              <td dir="rtl" lang="he" style="padding:28px 20px;text-align:right;font-family:Arial,'Noto Sans Hebrew',sans-serif;line-height:1.7;color:#172033;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:0 0 22px;">
                  <tr><td align="center" style="text-align:center;">
                    <img src="${APP_URL}/favicon.png" alt="לוגו STEPUP" width="56" height="56" style="display:block;width:56px;height:56px;margin:0 auto 8px;border:0;border-radius:14px;">
                    <div dir="ltr" style="color:#0f172a;font-size:21px;font-weight:700;line-height:1.2;">STEPUP</div>
                  </td></tr>
                </table>
                <h1 style="margin:0 0 14px;color:#0f172a;font-size:25px;line-height:1.45;text-align:right;">${escapeHtml(announcement.headline)}</h1>
                <p style="margin:0 0 20px;color:#475569;font-size:15px;line-height:1.8;">${highlightedIntro}</p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:0 0 12px;">
                  ${cards}
                </table>
                <table role="presentation" align="center" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 22px;">
                  <tr>
                    <td align="center" bgcolor="#0f172a" style="border-radius:10px;background:#0f172a;">
                      <a href="${APP_URL}" style="display:inline-block;padding:14px 22px;color:#ffffff;font-size:15px;font-weight:bold;line-height:1.4;text-align:center;text-decoration:none;">${escapeHtml(announcement.ctaText)}</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0;color:#64748b;font-size:13px;line-height:1.7;text-align:center;">${escapeHtml(announcement.footer)}</p>
              </td>
            </tr>
          </table>
          <!--[if mso]>
          </td></tr></table>
          <![endif]-->
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject: announcement.subject, preheader: announcement.preheader, text, html };
}

export function buildFeatureAnnouncementDraft() {
  const email = buildFeatureAnnouncementEmail();
  return { subject: email.subject, body: email.text };
}
