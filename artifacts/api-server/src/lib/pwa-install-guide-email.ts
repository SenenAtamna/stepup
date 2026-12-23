export const PWA_INSTALL_GUIDE_EMAIL_URL = "https://stepupapp.co/install";
export const FULL_PWA_INSTALL_GUIDE_MARKER = "STEPUP_FULL_PWA_INSTALL_GUIDE";

export const PWA_INSTALL_GUIDE_EMAIL_TEXT = [
  "טיפ לחיסכון בזמן בין טיפולים: הוספת StepUp למסך הבית בנייד",
  "אפשר לפתוח את StepUp בנגיעה אחת, במסך מלא כמו אפליקציה רגילה.",
  "באייפון: Safari → שיתוף → View More → Add to Home Screen.",
  "באנדרואיד: Chrome → תפריט 3 נקודות → התקנת אפליקציה / הוספה למסך הבית.",
  `למדריך ההתקנה המצולם (דקה אחת) ← ${PWA_INSTALL_GUIDE_EMAIL_URL}`,
].join("\n");

export function buildPwaInstallGuideEmailHtml(): string {
  return `
    <!-- ${FULL_PWA_INSTALL_GUIDE_MARKER} -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
      style="width:100%;margin:24px 0 8px;background:#f0fdfa;border:1px solid #ccfbf1;border-radius:14px;">
      <tr>
        <td dir="rtl" lang="he" style="padding:20px;text-align:right;direction:rtl;">
          <h2 style="margin:0 0 10px;color:#115e59;font-size:18px;line-height:1.5;">
            טיפ לחיסכון בזמן בין טיפולים: הוספת StepUp למסך הבית בנייד
          </h2>
          <p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.7;">
            אפשר לפתוח את StepUp בנגיעה אחת, במסך מלא כמו אפליקציה רגילה.
          </p>
          <p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.8;">
            <strong>באייפון:</strong> Safari → שיתוף → View More → Add to Home Screen.<br>
            <strong>באנדרואיד:</strong> Chrome → תפריט 3 נקודות → התקנת אפליקציה / הוספה למסך הבית.
          </p>
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0;">
            <tr>
              <td align="center" bgcolor="#0f766e" style="background:#0f766e;border-radius:8px;">
                <a href="${PWA_INSTALL_GUIDE_EMAIL_URL}"
                  style="display:block;padding:11px 16px;border-radius:8px;color:#ffffff;font-size:14px;font-weight:bold;line-height:1.5;text-align:center;text-decoration:none;">
                  למדריך ההתקנה המצולם (דקה אחת) ←
                </a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  `;
}

export function buildCompactPwaReminderEmailText(): string {
  return [
    "כדי להקל על העבודה שלכם — בלי לחפש את StepUp בכל פעם מחדש",
    "הוסיפו את StepUp למסך הבית בנייד וכנסו לתיקים ולתיעוד בלחיצה אחת בין מפגשים.",
    "באייפון (Safari): שיתוף ← הוספה למסך הבית (Add to Home Screen)",
    "באנדרואיד (Chrome): תפריט (⋮) ← הוספה למסך הבית",
    `למדריך ההתקנה המצולם (דקה אחת) ← ${PWA_INSTALL_GUIDE_EMAIL_URL}`,
  ].join("\n");
}

export function buildCompactPwaReminderEmailHtml(): string {
  return `
    <!-- STEPUP_COMPACT_PWA_INSTALL_REMINDER -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
      style="width:100%;margin:20px 0 8px;background:#f0fdfa;border:1px solid #ccfbf1;border-radius:10px;">
      <tr>
        <td dir="rtl" lang="he" style="padding:14px 16px;text-align:right;direction:rtl;">
          <p style="margin:0 0 6px;color:#115e59;font-size:14px;font-weight:bold;line-height:1.5;">
            כדי להקל על העבודה שלכם — בלי לחפש את StepUp בכל פעם מחדש
          </p>
          <p style="margin:0 0 8px;color:#334155;font-size:12px;line-height:1.65;">
            הוסיפו את StepUp למסך הבית בנייד וכנסו לתיקים ולתיעוד בלחיצה אחת בין מפגשים.
          </p>
          <p style="margin:0 0 8px;color:#334155;font-size:12px;line-height:1.65;">
            באייפון (<span dir="ltr">Safari</span>): שיתוף ← הוספה למסך הבית (<span dir="ltr">Add to Home Screen</span>)<br>
            באנדרואיד (<span dir="ltr">Chrome</span>): תפריט (⋮) ← הוספה למסך הבית
          </p>
          <a href="${PWA_INSTALL_GUIDE_EMAIL_URL}"
            style="color:#0f766e;font-size:13px;font-weight:bold;text-decoration:underline;">
            למדריך ההתקנה המצולם (דקה אחת) ←
          </a>
        </td>
      </tr>
    </table>
  `;
}

export function hasPwaInstallGuideContent(value: string): boolean {
  return value.toLowerCase().includes("/install") ||
    value.includes(FULL_PWA_INSTALL_GUIDE_MARKER) ||
    value.includes("STEPUP_COMPACT_PWA_INSTALL_REMINDER");
}

export function appendCompactPwaReminderEmailText(
  text: string,
  includePwaReminder: boolean,
): string {
  const footerMarker = "<!-- STEPUP_EMAIL_FOOTER -->";
  const cleanText = text.replace(footerMarker, "");
  if (!includePwaReminder || hasPwaInstallGuideContent(text)) return cleanText;
  if (text.includes(footerMarker)) {
    return text.replace(
      footerMarker,
      `${buildCompactPwaReminderEmailText()}\n\n`,
    );
  }
  return `${cleanText.trimEnd()}\n\n${buildCompactPwaReminderEmailText()}`;
}

export function appendCompactPwaReminderEmailHtml(
  html: string,
  includePwaReminder: boolean,
): string {
  if (!includePwaReminder || hasPwaInstallGuideContent(html)) return html;
  const reminder = buildCompactPwaReminderEmailHtml();
  const closingBody = html.toLowerCase().lastIndexOf("</body>");
  if (closingBody >= 0) {
    return `${html.slice(0, closingBody)}${reminder}${html.slice(closingBody)}`;
  }
  const closingDiv = html.toLowerCase().lastIndexOf("</div>");
  if (closingDiv >= 0) {
    return `${html.slice(0, closingDiv)}${reminder}${html.slice(closingDiv)}`;
  }
  return `${html}${reminder}`;
}

export function addCompactPwaReminderToEmailContent(
  content: string,
  includePwaReminder: boolean,
): string {
  const footerMarker = "<!-- STEPUP_EMAIL_FOOTER -->";
  if (!includePwaReminder || hasPwaInstallGuideContent(content)) {
    return content.replace(footerMarker, "");
  }
  const reminder = buildCompactPwaReminderEmailHtml();
  if (content.includes(footerMarker)) {
    return content.replace(footerMarker, `${reminder}\n${footerMarker}`);
  }
  return `${content}\n${reminder}`;
}
