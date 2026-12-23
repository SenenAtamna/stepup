import { publicAppOrigin } from "./public-app-url";
import { addCompactPwaReminderToEmailContent } from "./pwa-install-guide-email";

/**
 * Shared, privacy-safe branding for transactional emails.
 *
 * Email clients commonly block inline SVG and data URLs, so use the public
 * PNG favicon served by the app. The alt text keeps the message identifiable
 * when remote images are disabled.
 */
export function buildEmailBrandHeader(appOrigin = publicAppOrigin()): string {
  const logoUrl = `${appOrigin.replace(/\/$/, "")}/favicon.png`;

  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:0 0 28px;">
      <tr>
        <td align="center" style="text-align:center;">
      <img
        src="${logoUrl}"
        alt="STEPUP logo"
        width="64"
        height="64"
        style="display:block;width:64px;height:64px;margin:0 auto 10px;border:0;border-radius:16px;"
      />
      <div style="color:#0f172a;font-size:22px;font-weight:700;line-height:1.2;">STEPUP</div>
        </td>
      </tr>
    </table>
  `;
}

/**
 * Wraps email content in a fluid table with an Outlook-specific fixed-width
 * fallback. Email clients do not consistently honor max-width on divs.
 */
export function buildEmailDocument(
  content: string,
  options: { includePwaReminder?: boolean } = {},
): string {
  const emailContent = addCompactPwaReminderToEmailContent(
    content,
    options.includePwaReminder === true,
  );
  return `<!doctype html>
<html lang="he" dir="rtl">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
  </head>
  <body dir="rtl" style="margin:0;background:#eef4f7;font-family:Arial,'Noto Sans Hebrew',sans-serif;color:#172033;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#eef4f7;">
      <tr>
        <td align="center" style="padding:24px 12px;">
          <!--[if mso]>
          <table role="presentation" width="560" align="center" cellspacing="0" cellpadding="0" border="0"><tr><td>
          <![endif]-->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:560px;background:#ffffff;">
            <tr>
              <td dir="rtl" lang="he" style="padding:32px;text-align:right;font-family:Arial,'Noto Sans Hebrew',sans-serif;line-height:1.7;color:#172033;">
                 ${emailContent}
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
}