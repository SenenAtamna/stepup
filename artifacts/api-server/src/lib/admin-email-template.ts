import { buildEmailBrandHeader } from "./email-brand";
import { publicAppOrigin } from "./public-app-url";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderContent(content: string): string {
  const blocks = content.replaceAll("\r\n", "\n").split(/\n{2,}/);

  return blocks
    .map((block) => {
      const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
      if (lines.length === 0) return "";

      if (lines.length === 1) {
        const heading = /^(\d{1,2}\.)\s+(.+)$/.exec(lines[0]);
        if (heading) {
          return `<h2 dir="rtl" lang="he" style="margin:0 0 14px;text-align:right;direction:rtl;font-size:19px;line-height:1.5;color:#102a43;"><bdi dir="ltr" style="unicode-bidi:isolate;">${escapeHtml(heading[1])}</bdi> <span dir="rtl">${escapeHtml(heading[2])}</span></h2>`;
        }
      }

      const isList = lines.every((line) => /^[•*-]\s+/.test(line));
      if (isList) {
        const items = lines
          .map((line) => line.replace(/^[•*-]\s+/, ""))
          .map((line) => `<li style="margin:0 0 8px;">${escapeHtml(line)}</li>`)
          .join("");
        return `<ul style="margin:0 0 18px;padding-right:22px;">${items}</ul>`;
      }

      return `<p style="margin:0 0 18px;line-height:1.8;">${lines
        .map(escapeHtml)
        .join("<br>")}</p>`;
    })
    .filter(Boolean)
    .join("");
}

export function buildAdminEmailHtml(
  subject: string,
  content: string,
  options: { unsubscribeUrl?: string; supportWhatsAppUrl?: string } = {},
): string {
  const safeSubject = escapeHtml(subject);
  const renderedContent = renderContent(content);
  const appOrigin = publicAppOrigin();
  const unsubscribeFooter = options.unsubscribeUrl
    ? `<p style="margin:0;color:#627d98;font-size:13px;line-height:1.7;">
        קיבלתם את העדכון כי בחרתם לקבל הודעות מ-STEPUP.
        <a href="${escapeHtml(options.unsubscribeUrl)}" style="color:#0f766e;">להסרה מרשימת העדכונים ללא התחברות</a>
      </p>`
    : `<p style="margin:0;color:#627d98;font-size:13px;line-height:1.7;">
        הכפתור יוביל אתכם לאפליקציית STEPUP. אם לא ביקשתם לקבל את ההודעה, אפשר להתעלם ממנה.
      </p>`;
  const supportLink = options.supportWhatsAppUrl
    ? `<p style="margin:0 0 22px;color:#334e68;font-size:14px;line-height:1.7;">
        <a href="${escapeHtml(options.supportWhatsAppUrl)}" style="color:#0f766e;font-weight:bold;">לשאלות או להצעות לשיפור — דברו איתנו ב-WhatsApp על STEPUP</a>
      </p>`
    : "";

  return `<!doctype html>
<html lang="he" dir="rtl">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${safeSubject}</title>
  </head>
  <body style="margin:0;background:#eef4f7;color:#172b4d;font-family:Arial,'Noto Sans Hebrew',sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safeSubject}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#eef4f7;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <!--[if mso]>
          <table role="presentation" width="620" align="center" cellspacing="0" cellpadding="0" border="0"><tr><td>
          <![endif]-->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:620px;">
            <tr>
              <td dir="rtl" lang="he" style="box-sizing:border-box;width:100%;padding:24px 20px;background:#102a43;border-radius:16px 16px 0 0;text-align:right;direction:rtl;overflow-wrap:break-word;">
                <div dir="rtl" lang="he" style="margin-top:8px;max-width:100%;color:#ffffff;font-size:22px;font-weight:bold;line-height:1.45;text-align:right;direction:rtl;white-space:normal;overflow-wrap:break-word;">כלים שעוזרים להתקדם</div>
              </td>
            </tr>
            <tr>
              <td dir="rtl" lang="he" style="padding:36px 32px 28px;background:#ffffff;text-align:right;">
                ${buildEmailBrandHeader(appOrigin)}
                <h1 style="margin:0 0 24px;color:#102a43;font-size:26px;line-height:1.35;">${safeSubject}</h1>
                <div style="color:#334e68;font-size:16px;">${renderedContent}</div>
                ${supportLink}
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:28px 0 26px;">
                  <tr>
                    <td align="center" bgcolor="#13b8a6" style="padding:14px 28px;border-radius:10px;background:#13b8a6;">
                      <a href="${appOrigin}" style="display:block;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none;">כניסה ל-STEPUP</a>
                    </td>
                  </tr>
                </table>
                ${unsubscribeFooter}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 32px;background:#f7fafc;border-radius:0 0 16px 16px;text-align:center;color:#829ab1;font-size:12px;">
                <p style="margin:0 0 6px;">STEPUP — <a href="${escapeHtml(appOrigin)}" style="color:#486581;">${escapeHtml(appOrigin)}</a></p>
                <p style="margin:0;">מערכת עבודה מקצועית למטפלים</p>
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