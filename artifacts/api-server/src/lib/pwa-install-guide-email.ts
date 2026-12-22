export const PWA_INSTALL_GUIDE_EMAIL_URL = "https://stepupapp.co/install";

export const PWA_INSTALL_GUIDE_EMAIL_TEXT = [
  "טיפ לחיסכון בזמן בין טיפולים: הוספת StepUp למסך הבית בנייד",
  "אפשר לפתוח את StepUp בנגיעה אחת, במסך מלא כמו אפליקציה רגילה.",
  "באייפון: Safari → שיתוף → View More → Add to Home Screen.",
  "באנדרואיד: Chrome → תפריט 3 נקודות → התקנת אפליקציה / הוספה למסך הבית.",
  `למדריך ההתקנה המצולם (דקה אחת) ← ${PWA_INSTALL_GUIDE_EMAIL_URL}`,
].join("\n");

export function buildPwaInstallGuideEmailHtml(): string {
  return `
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
