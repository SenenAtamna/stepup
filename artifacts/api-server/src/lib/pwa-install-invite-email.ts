import { buildEmailBrandHeader, buildEmailDocument } from "./email-brand";

export const PWA_INSTALL_URL = "https://stepupapp.co/install";
export const PWA_INSTALL_INVITE_SUBJECT =
  "StepUp על מסך הבית שלך בנייד — גישה מהירה בנגיעה אחת בין טיפולים";

const INTRO =
  "שדרגנו את StepUp כך שאפשר להיכנס למרחב העבודה מהנייד בנגיעה אחת — ממש כמו אפליקציה רגילה על מסך הבית, בלי לחפש כרטיסיות פתוחות בדפדפן.";

const BENEFITS = [
  "כניסה מיידית בין טיפול לטיפול",
  "מסך מלא ונוח לתיעוד מהיר בנייד",
  "עבודה רציפה מכל מכשיר — אייפון ואנדרואיד",
];

const INSTALL_SUMMARY =
  "באייפון: דרך Safari → כפתור השיתוף → View More → Add to Home Screen.\n" +
  "באנדרואיד: דרך Chrome → תפריט 3 הנקודות → ״הוספה למסך הבית״ או ״התקנת אפליקציה״.";

export function buildPwaInstallInviteEmail(): {
  subject: string;
  html: string;
  text: string;
} {
  const benefitRows = BENEFITS.map(
    (benefit) => `<tr>
      <td valign="top" style="padding:0 0 12px;text-align:right;color:#334155;font-size:16px;line-height:1.65;">
        <span style="color:#0f766e;font-weight:bold;">•</span>&nbsp; ${benefit}
      </td>
    </tr>`,
  ).join("");

  const content = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:0 0 24px;">
      <tr>
        <td dir="rtl" lang="he" style="padding:28px 24px 0;text-align:right;direction:rtl;">
          ${buildEmailBrandHeader("https://stepupapp.co")}
          <h1 dir="rtl" lang="he" style="margin:0 0 16px;text-align:right;color:#115e59;font-size:24px;line-height:1.45;">
            StepUp תמיד בהישג יד
          </h1>
          <p dir="rtl" lang="he" style="margin:0 0 22px;text-align:right;color:#334155;font-size:16px;line-height:1.8;">
            ${INTRO}
          </p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:0 0 24px;">
            ${benefitRows}
          </table>
          <table role="presentation" align="center" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
            <tr>
              <td align="center" bgcolor="#0f766e" style="background:#0f766e;border-radius:10px;">
                <a href="${PWA_INSTALL_URL}" style="display:block;padding:15px 24px;border-radius:10px;color:#ffffff;font-size:16px;font-weight:bold;line-height:1.4;text-align:center;text-decoration:none;">
                  למדריך ההתקנה המצולם (דקה אחת) ←
                </a>
              </td>
            </tr>
          </table>
          <p dir="rtl" lang="he" style="margin:0 0 18px;text-align:right;color:#475569;font-size:14px;line-height:1.8;">
            <strong>בקצרה:</strong><br>
            באייפון: Safari → כפתור השיתוף → View More → Add to Home Screen.<br>
            באנדרואיד: Chrome → תפריט 3 הנקודות → ״הוספה למסך הבית״ או ״התקנת אפליקציה״.
          </p>
          <p dir="rtl" lang="he" style="margin:0 0 8px;text-align:right;color:#334155;font-size:15px;line-height:1.8;">
            בחום,<br>צוות StepUp
          </p>
          <p dir="rtl" lang="he" style="margin:0;text-align:right;color:#475569;font-size:14px;line-height:1.7;">
            אם הכפתור לא נפתח, אפשר להיכנס למדריך כאן:
            <a href="${PWA_INSTALL_URL}" style="color:#0f766e;text-decoration:underline;">${PWA_INSTALL_URL}</a>
          </p>
        </td>
      </tr>
    </table>
  `;

  const html = buildEmailDocument(content)
    .replace("background:#eef4f7;font-family", "background:#f8fafc;font-family")
    .replaceAll("#eef4f7", "#f8fafc")
    .replace(
      "width:100%;max-width:560px;background:#ffffff;",
      "width:100%;max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;",
    );
  const text = [
    "StepUp על מסך הבית שלך בנייד",
    "",
    INTRO,
    "",
    ...BENEFITS.map((benefit) => `• ${benefit}`),
    "",
    `למדריך ההתקנה המצולם (דקה אחת) ← ${PWA_INSTALL_URL}`,
    "",
    "בקצרה:",
    INSTALL_SUMMARY,
    "",
    "בחום,",
    "צוות StepUp",
    "",
    `אם הכפתור לא נפתח, אפשר להיכנס למדריך כאן: ${PWA_INSTALL_URL}`,
  ].join("\n");

  return {
    subject: PWA_INSTALL_INVITE_SUBJECT,
    html,
    text,
  };
}
