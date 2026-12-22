import { buildEmailBrandHeader, buildEmailDocument } from "./email-brand";

export const PWA_INSTALL_URL = "https://stepupapp.co/install";
export const PWA_INSTALL_INVITE_SUBJECT =
  "StepUp על מסך הבית שלך בנייד — גישה מהירה בנגיעה אחת בין טיפולים";
export const PWA_INSTALL_INVITE_TEMPLATE_KEY = "pwa_install_invite";
// Drafts have no template column; store this private marker in body and strip it from API responses.
const PWA_INSTALL_INVITE_DRAFT_MARKER = "[[STEPUP_PWA_INSTALL_INVITE_V1]]";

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

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildPwaInstallInviteEmail(options: {
  appOrigin?: string;
  unsubscribeUrl?: string;
  supportWhatsAppUrl?: string;
} = {}): {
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
  const appOrigin = (options.appOrigin ?? "https://stepupapp.co").replace(/\/$/, "");

  const content = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:0 0 24px;">
      <tr>
        <td dir="rtl" lang="he" style="padding:28px 24px 0;text-align:right;direction:rtl;">
          ${buildEmailBrandHeader(appOrigin)}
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
      ${
        options.supportWhatsAppUrl
          ? `<tr>
              <td dir="rtl" lang="he" style="padding:0 24px 14px;text-align:right;color:#334155;font-size:14px;line-height:1.7;">
                <a href="${escapeHtml(options.supportWhatsAppUrl)}" style="color:#0f766e;font-weight:bold;text-decoration:underline;">
                  לשאלות או להצעות לשיפור — דברו איתנו ב-WhatsApp על STEPUP
                </a>
              </td>
            </tr>`
          : ""
      }
      ${
        options.unsubscribeUrl
          ? `<tr>
              <td dir="rtl" lang="he" style="padding:18px 24px 24px;text-align:right;direction:rtl;background:#f8fafc;border-top:1px solid #d9e2ec;color:#334e68;font-size:14px;line-height:1.7;">
                <p style="margin:0 0 12px;">
                  קיבלתם את העדכון כי בחרתם לקבל הודעות מ-STEPUP. אפשר להסיר את ההרשמה בכל עת, ללא צורך בהתחברות.
                </p>
                <p style="margin:0 0 12px;">
                  מפעיל השירות: STEPUP — <a href="${escapeHtml(appOrigin)}" style="color:#0f766e;text-decoration:underline;">${escapeHtml(appOrigin)}</a>
                </p>
                <a href="${escapeHtml(options.unsubscribeUrl)}" style="color:#0f766e;font-weight:bold;text-decoration:underline;">
                  להסרה מרשימת העדכונים
                </a>
              </td>
            </tr>`
          : ""
      }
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
    ...(options.unsubscribeUrl
      ? [
          "",
          "קיבלתם את העדכון כי בחרתם לקבל הודעות מ-STEPUP.",
          `להסרה מרשימת העדכונים ללא התחברות: ${options.unsubscribeUrl}`,
          `מפעיל השירות: STEPUP — ${appOrigin}`,
          options.supportWhatsAppUrl
            ? `לשאלות או להצעות לשיפור ב-WhatsApp: ${options.supportWhatsAppUrl}`
            : "",
        ].filter(Boolean)
      : []),
  ].join("\n");

  return {
    subject: PWA_INSTALL_INVITE_SUBJECT,
    html,
    text,
  };
}

export function createPwaInstallInviteDraftBody(): string {
  return `${PWA_INSTALL_INVITE_DRAFT_MARKER}\n${buildPwaInstallInviteEmail().text}`;
}

export function isPwaInstallInviteDraftBody(value: unknown): value is string {
  return value === createPwaInstallInviteDraftBody();
}

export function hasPwaInstallInviteDraftMarker(value: unknown): value is string {
  return typeof value === "string" &&
    value.startsWith(`${PWA_INSTALL_INVITE_DRAFT_MARKER}\n`);
}

export function markPwaInstallInviteDraftBody(value: string): string {
  return hasPwaInstallInviteDraftMarker(value)
    ? value
    : `${PWA_INSTALL_INVITE_DRAFT_MARKER}\n${value}`;
}

export function stripPwaInstallInviteDraftMarker(value: string): string {
  return hasPwaInstallInviteDraftMarker(value)
    ? value.slice(PWA_INSTALL_INVITE_DRAFT_MARKER.length + 1)
    : value;
}
